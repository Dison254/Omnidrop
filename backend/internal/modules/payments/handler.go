package payments

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/sparkdrop/backend/internal/audit"
	"github.com/sparkdrop/backend/internal/core/mpesa"
	"github.com/sparkdrop/backend/internal/core/paymentstate"
	"github.com/sparkdrop/backend/internal/core/phone"
	"github.com/sparkdrop/backend/internal/database"
	"github.com/sparkdrop/backend/internal/deps"
	"github.com/sparkdrop/backend/internal/httpx"
	mpesaclient "github.com/sparkdrop/backend/internal/integrations/mpesa"
	"github.com/sparkdrop/backend/internal/modules/notifications"
)

type Handler struct{ d *deps.Deps }

func NewHandler(d *deps.Deps) *Handler { return &Handler{d} }

func (h *Handler) RegisterCustomer(g *gin.RouterGroup) {
	g.POST("/payments/mpesa/stk-push", h.stkPush)
	g.GET("/payments/:id", h.get)
}

// RegisterCallback mounts the Daraja callback. Daraja does not sign callbacks, so the URL carries a
// secret segment (set MPESA_CALLBACK_SECRET and register the full URL with Safaricom), and the handler
// also matches the CheckoutRequestID to a payment we created and verifies the amount.
func (h *Handler) RegisterCallback(g *gin.RouterGroup) {
	g.POST("/payments/mpesa/callback/:secret", h.callback)
}

func (h *Handler) RegisterAdmin(g *gin.RouterGroup) {
	g.GET("/payments", h.adminList)
	g.POST("/payments/:id/reconcile", h.reconcile)
}

type stkReq struct {
	OrderID string `json:"order_id" binding:"required,uuid"`
	Phone   string `json:"phone"`
}

// stkPush prompts the customer's phone. It does NOT mark anything paid: only a verified callback does.
func (h *Handler) stkPush(c *gin.Context) {
	var req stkReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "order_id is required")
		return
	}
	var payID, status, method, orderStatus, orderNumber, savedPhone string
	var amount int64
	err := h.d.DB.QueryRow(c, `
		SELECT p.id, p.status::text, p.payment_method::text, o.order_status::text, o.order_number, COALESCE(p.phone,''), p.amount
		  FROM payments p JOIN orders o ON o.id = p.order_id
		 WHERE p.order_id = $1 AND o.customer_id = $2`, req.OrderID, httpx.UserID(c)).
		Scan(&payID, &status, &method, &orderStatus, &orderNumber, &savedPhone, &amount)
	if err != nil {
		httpx.NotFound(c, "order")
		return
	}
	if method != "mpesa" || orderStatus == "cancelled" {
		httpx.Conflict(c, "not_payable", "this order cannot be paid with M-Pesa")
		return
	}
	if status == "paid" {
		httpx.Conflict(c, "already_paid", "this order is already paid")
		return
	}
	payPhone := savedPhone
	if req.Phone != "" {
		p, err := phone.Normalize(req.Phone)
		if err != nil {
			httpx.BadRequest(c, "enter a valid M-Pesa phone number")
			return
		}
		payPhone = p
	}
	whole, ok := mpesa.WholeShillings(amount)
	if !ok {
		httpx.BadRequest(c, "this amount cannot be paid with M-Pesa")
		return
	}
	// In sandbox/test mode, prompt for KSh 1 so live Daraja testing does not require full amounts.
	if strings.EqualFold(h.d.Cfg.MpesaEnv, "sandbox") {
		whole = 1
	}
	resp, err := h.d.Mpesa.STKPush(c, payPhone, whole, orderNumber, "SparkDrop")
	if errors.Is(err, mpesaclient.ErrNotConfigured) {
		httpx.Fail(c, http.StatusServiceUnavailable, "mpesa_unavailable", "M-Pesa is not available right now, please choose cash on delivery")
		return
	}
	if err != nil {
		h.d.Log.Error("stk push failed", "order", orderNumber, "err", err)
		httpx.Fail(c, http.StatusBadGateway, "mpesa_error", "we could not reach M-Pesa, please try again")
		return
	}
	// A new prompt replaces the previous CheckoutRequestID; an old prompt's late callback will no longer match.
	if _, err := h.d.DB.Exec(c, `UPDATE payments SET checkout_request_id = $2, merchant_request_id = $3, phone = $4, status = 'pending', failure_reason = NULL, updated_at = now()
		WHERE id = $1 AND status <> 'paid'`, payID, resp.CheckoutRequestID, resp.MerchantRequestID, payPhone); err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.OK(c, gin.H{"payment_id": payID, "status": "pending", "message": resp.CustomerMessage})
}

func (h *Handler) callback(c *gin.Context) {
	accepted := gin.H{"ResultCode": 0, "ResultDesc": "Accepted"}
	if h.d.Cfg.MpesaCallbackSecret != "" && c.Param("secret") != h.d.Cfg.MpesaCallbackSecret {
		c.Status(http.StatusNotFound) // do not confirm the route exists
		return
	}
	body, err := io.ReadAll(io.LimitReader(c.Request.Body, 64<<10))
	if err != nil {
		c.JSON(http.StatusOK, accepted)
		return
	}
	res, err := paymentstate.ParseSTKCallback(body)
	if err != nil {
		h.d.Log.Warn("unparseable mpesa callback", "err", err)
		c.JSON(http.StatusOK, accepted) // always 200 so Safaricom stops retrying garbage
		return
	}
	if err := h.applyResult(c, res, body); err != nil {
		// Our failure: return non-200 so Safaricom retries, and the idempotent insert makes the retry safe.
		h.d.Log.Error("mpesa callback processing failed", "checkout", res.CheckoutRequestID, "err", err)
		c.Status(http.StatusInternalServerError)
		return
	}
	c.JSON(http.StatusOK, accepted)
}

// applyResult is idempotent: payment_callbacks.provider_event_id is unique per CheckoutRequestID+ResultCode,
// so a repeated callback cannot double-pay or double-deduct stock.
func (h *Handler) applyResult(ctx context.Context, res paymentstate.STKResult, raw []byte) error {
	return database.InTx(ctx, h.d.DB, func(tx pgx.Tx) error {
		eventID := res.CheckoutRequestID + ":" + itoa(res.ResultCode)
		payload := raw
		if !json.Valid(payload) {
			payload = []byte(`{}`)
		}
		tag, err := tx.Exec(ctx, `INSERT INTO payment_callbacks (provider_event_id, callback_payload) VALUES ($1,$2) ON CONFLICT (provider_event_id) DO NOTHING`, eventID, payload)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return nil // already processed
		}

		var payID, orderID, customerID, status string
		var amount int64
		err = tx.QueryRow(ctx, `SELECT p.id, p.order_id, o.customer_id, p.status::text, p.amount
			FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.checkout_request_id = $1 FOR UPDATE OF p`, res.CheckoutRequestID).
			Scan(&payID, &orderID, &customerID, &status, &amount)
		if database.IsNotFound(err) {
			_, err = tx.Exec(ctx, `UPDATE payment_callbacks SET processing_status = 'unmatched' WHERE provider_event_id = $1`, eventID)
			return err
		}
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE payment_callbacks SET payment_id = $2 WHERE provider_event_id = $1`, eventID, payID); err != nil {
			return err
		}
		if status == "paid" {
			_, err = tx.Exec(ctx, `UPDATE payment_callbacks SET processing_status = 'duplicate' WHERE provider_event_id = $1`, eventID)
			return err
		}

		expectedAmount := amount // amount is OUR stored amount, never the callback's claim
		if strings.EqualFold(h.d.Cfg.MpesaEnv, "sandbox") {
			expectedAmount = 100 // 1 KES in minor units to match the sandbox STK Push prompt
		}
		verr := paymentstate.Verify(res, expectedAmount)
		if verr != nil {
			reason := res.ResultDesc
			if errors.Is(verr, paymentstate.ErrAmountMismatch) {
				reason = "amount mismatch: needs manual review"
			}
			if _, err := tx.Exec(ctx, `UPDATE payments SET status = 'failed', failure_reason = $2, updated_at = now() WHERE id = $1`, payID, reason); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `UPDATE orders SET payment_status = 'failed', updated_at = now() WHERE id = $1 AND payment_status <> 'paid'`, orderID); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `UPDATE payment_callbacks SET processing_status = 'failed' WHERE provider_event_id = $1`, eventID); err != nil {
				return err
			}
			return notifications.Enqueue(ctx, tx, customerID, notifications.InApp, "Payment not completed",
				"Your M-Pesa payment did not go through. You can try again from your order.")
		}

		// A receipt number can only ever belong to one payment (unique constraint) - a replayed receipt fails here.
		if _, err := tx.Exec(ctx, `UPDATE payments SET status = 'paid', transaction_reference = $2, provider_reference = $3, failure_reason = NULL, updated_at = now() WHERE id = $1`,
			payID, res.Receipt, res.MerchantRequestID); err != nil {
			return err
		}
		var prevOrderStatus string
		if err := tx.QueryRow(ctx, `SELECT order_status::text FROM orders WHERE id = $1`, orderID).Scan(&prevOrderStatus); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			UPDATE orders
			   SET payment_status = 'paid',
			       order_status   = CASE WHEN order_status = 'pending_confirmation' THEN 'confirmed'::order_status ELSE order_status END,
			       updated_at     = now()
			 WHERE id = $1`, orderID); err != nil {
			return err
		}
		if prevOrderStatus == "pending_confirmation" {
			if _, err := tx.Exec(ctx, `
				INSERT INTO order_status_history (order_id, previous_status, new_status, notes)
				VALUES ($1, 'pending_confirmation', 'confirmed', $2)`,
				orderID, "M-Pesa payment verified ("+res.Receipt+")"); err != nil {
				return err
			}
		}
		// Payment received: the reservation no longer expires while awaiting admin confirmation.
		if _, err := tx.Exec(ctx, `UPDATE stock_reservations SET expires_at = now() + interval '7 days'
			WHERE status = 'active' AND order_item_id IN (SELECT id FROM order_items WHERE order_id = $1)`, orderID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE payment_callbacks SET processing_status = 'processed' WHERE provider_event_id = $1`, eventID); err != nil {
			return err
		}
		return notifications.Enqueue(ctx, tx, customerID, notifications.InApp, "Payment received",
			"We received your M-Pesa payment ("+res.Receipt+"). Thank you!")
	})
}

func itoa(n int) string {
	b, _ := json.Marshal(n)
	return string(b)
}

func (h *Handler) get(c *gin.Context) {
	var id, orderID, status, method string
	var amount int64
	var ref, reason *string
	err := h.d.DB.QueryRow(c, `SELECT p.id, p.order_id, p.status::text, p.payment_method::text, p.amount, p.transaction_reference, p.failure_reason
		FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.id = $1 AND o.customer_id = $2`, c.Param("id"), httpx.UserID(c)).
		Scan(&id, &orderID, &status, &method, &amount, &ref, &reason)
	if err != nil {
		httpx.NotFound(c, "payment")
		return
	}
	httpx.OK(c, gin.H{"id": id, "order_id": orderID, "status": status, "method": method, "amount": amount, "receipt": ref, "failure_reason": reason})
}

// ---------- admin ----------

func (h *Handler) adminList(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `SELECT p.id, o.order_number, p.payment_method::text, p.status::text, p.amount, p.transaction_reference, p.failure_reason, p.created_at
		FROM payments p JOIN orders o ON o.id = p.order_id
		WHERE ($1 = '' OR p.status::text = $1) ORDER BY p.created_at DESC LIMIT 100`, c.Query("status"))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, num, method, status string
		var amount int64
		var ref, reason *string
		var at any
		if err := rows.Scan(&id, &num, &method, &status, &amount, &ref, &reason, &at); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{"id": id, "order_number": num, "method": method, "status": status, "amount": amount, "receipt": ref, "failure_reason": reason, "created_at": at})
	}
	httpx.OK(c, out)
}

// reconcile handles a callback that never arrived. It asks Daraja for the prompt's outcome.
// STK Query does not return the M-Pesa receipt, so confirming a success needs the receipt number
// from the M-Pesa statement, supplied by the admin.
func (h *Handler) reconcile(c *gin.Context) {
	var req struct {
		Receipt string `json:"receipt" binding:"omitempty,min=8,max=20,alphanum"`
	}
	_ = c.ShouldBindJSON(&req)
	var checkout *string
	var status string
	var amount int64
	if err := h.d.DB.QueryRow(c, `SELECT checkout_request_id, status::text, amount FROM payments WHERE id = $1`, c.Param("id")).Scan(&checkout, &status, &amount); err != nil {
		httpx.NotFound(c, "payment")
		return
	}
	if status == "paid" {
		httpx.OK(c, gin.H{"status": "paid", "note": "already paid"})
		return
	}
	if checkout == nil {
		httpx.Conflict(c, "no_prompt", "no M-Pesa prompt was ever sent for this payment")
		return
	}
	q, err := h.d.Mpesa.STKQuery(c, *checkout)
	if err != nil {
		httpx.Fail(c, http.StatusBadGateway, "mpesa_error", "could not query M-Pesa: "+err.Error())
		return
	}
	if q.ResultCode != "0" {
		httpx.OK(c, gin.H{"status": status, "mpesa_result_code": q.ResultCode, "mpesa_result": q.ResultDesc})
		return
	}
	if req.Receipt == "" {
		httpx.OK(c, gin.H{"status": status, "mpesa_result_code": "0",
			"note": "M-Pesa says this payment succeeded. Send the receipt number from the M-Pesa statement as `receipt` to confirm it."})
		return
	}
	res := paymentstate.STKResult{CheckoutRequestID: *checkout, ResultCode: 0, ResultDesc: q.ResultDesc, AmountMinor: amount, Receipt: req.Receipt}
	raw, _ := json.Marshal(gin.H{"source": "reconcile", "by": httpx.UserID(c), "receipt": req.Receipt})
	// distinct event id so a reconcile after an earlier failed callback is not swallowed by idempotency
	res.CheckoutRequestID = *checkout
	if err := h.applyResult(c, res, raw); err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	_ = audit.Log(c, h.d.DB, httpx.UserID(c), "payment.reconcile", "payment", c.Param("id"), gin.H{"receipt": req.Receipt})
	httpx.OK(c, gin.H{"status": "paid"})
}
