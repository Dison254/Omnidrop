package orders

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/sparkdrop/backend/internal/core/mpesa"
	"github.com/sparkdrop/backend/internal/core/phone"
	"github.com/sparkdrop/backend/internal/core/pricing"
	"github.com/sparkdrop/backend/internal/database"
	"github.com/sparkdrop/backend/internal/httpx"
	"github.com/sparkdrop/backend/internal/modules/inventory"
	"github.com/sparkdrop/backend/internal/modules/notifications"
)

// userError is a business-rule failure that maps to a clean HTTP response.
type userError struct {
	status int
	code   string
	msg    string
}

func (e *userError) Error() string { return e.msg }

func fail(status int, code, msg string) error { return &userError{status, code, msg} }

func writeErr(c *gin.Context, h *Handler, err error) {
	var ue *userError
	if errors.As(err, &ue) {
		httpx.Fail(c, ue.status, ue.code, ue.msg)
		return
	}
	httpx.Internal(c, h.d.Log, err)
}

type createReq struct {
	AddressID     string `json:"address_id" binding:"required,uuid"`
	PaymentMethod string `json:"payment_method" binding:"required,oneof=mpesa cod"`
	CouponCode    string `json:"coupon_code" binding:"omitempty,max=40"`
	Phone         string `json:"phone"` // M-Pesa number; defaults to the account phone
}

type cartLine struct {
	variantID, productID, name, sku string
	attrs                           []byte
	price, cost                     int64
	qty                             int
}

// create turns the customer's server-side cart into an order. Nothing the client sends about prices,
// totals or stock is trusted: totals come from pricing.Compute over current database prices, and
// stock is reserved with conditional UPDATEs inside the same transaction.
func (h *Handler) create(c *gin.Context) {
	var req createReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "address_id and payment_method (mpesa or cod) are required")
		return
	}
	userID := httpx.UserID(c)
	idemKey := strings.TrimSpace(c.GetHeader("Idempotency-Key"))
	if len(idemKey) > 80 {
		httpx.BadRequest(c, "Idempotency-Key is too long")
		return
	}

	// A retried request with the same key returns the original order instead of creating a duplicate.
	if idemKey != "" {
		if existing, err := h.orderSummary(c, userID, idemKey); err == nil {
			httpx.OK(c, existing)
			return
		}
	}

	var result gin.H
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		var accountPhone string

		err := tx.QueryRow(c, `
    SELECT COALESCE(phone, '')
    FROM users
    WHERE id = $1
      AND status = 'active'
`, userID).Scan(&accountPhone)

		if errors.Is(err, pgx.ErrNoRows) {
			return fail(
				http.StatusForbidden,
				"account_disabled",
				"your account does not exist or is not active",
			)
		}

		if err != nil {
			return fmt.Errorf("checking customer account: %w", err)
		}

		var cartID string
		if err := tx.QueryRow(c, `SELECT id FROM carts WHERE user_id = $1 AND status = 'active'`, userID).Scan(&cartID); err != nil {
			return fail(http.StatusBadRequest, "empty_cart", "your cart is empty")
		}
		rows, err := tx.Query(c, `
			SELECT v.id, p.id, p.name, v.sku, v.attributes, v.price, v.cost_price, ci.quantity, v.is_active AND p.status = 'published'
			  FROM cart_items ci JOIN product_variants v ON v.id = ci.variant_id JOIN products p ON p.id = v.product_id
			 WHERE ci.cart_id = $1 ORDER BY v.id`, cartID)
		if err != nil {
			return err
		}
		var lines []cartLine
		for rows.Next() {
			var l cartLine
			var live bool
			if err := rows.Scan(&l.variantID, &l.productID, &l.name, &l.sku, &l.attrs, &l.price, &l.cost, &l.qty, &live); err != nil {
				rows.Close()
				return err
			}
			if !live {
				rows.Close()
				return fail(http.StatusConflict, "item_unavailable", fmt.Sprintf("%s is no longer available, remove it from your cart", l.name))
			}
			lines = append(lines, l)
		}
		rows.Close()
		if len(lines) == 0 {
			return fail(http.StatusBadRequest, "empty_cart", "your cart is empty")
		}

		var town string
		var estate *string
		if err := tx.QueryRow(c, `SELECT town, estate FROM addresses WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
			req.AddressID, userID).Scan(&town, &estate); err != nil {
			return fail(http.StatusBadRequest, "bad_address", "choose one of your saved delivery addresses")
		}
		fee, err := deliveryFee(c, tx, town, estate)
		if err != nil {
			return err
		}

		var coupon *pricing.Coupon
		var couponID string
		if code := strings.TrimSpace(req.CouponCode); code != "" {
			coupon, couponID, err = loadCoupon(c, tx, code, userID)
			if err != nil {
				return err
			}
		}

		pl := make([]pricing.Line, len(lines))
		for i, l := range lines {
			pl[i] = pricing.Line{UnitPrice: l.price, Quantity: l.qty}
		}
		totals, err := pricing.Compute(pl, coupon, fee)
		switch {
		case errors.Is(err, pricing.ErrBelowMinimum):
			return fail(http.StatusBadRequest, "coupon_minimum", "your order is below the minimum for this coupon")
		case err != nil:
			return fail(http.StatusBadRequest, "bad_order", err.Error())
		}

		payPhone := accountPhone
		if strings.TrimSpace(req.Phone) != "" {
			p, err := phone.Normalize(req.Phone)
			if err != nil {
				return fail(http.StatusBadRequest, "bad_phone", "enter a valid Kenyan phone number (e.g. 0712345678)")
			}
			payPhone = p
			if accountPhone == "" {
				_, _ = tx.Exec(c, `UPDATE users SET phone = $2, updated_at = now() WHERE id = $1 AND phone IS NULL`, userID, p)
			}
		}
		if payPhone == "" {
			return fail(http.StatusBadRequest, "phone_required", "enter a valid Kenyan phone number for delivery and payment")
		}

		if req.PaymentMethod == "cod" {
			if totals.Total > h.d.Cfg.CODMaxOrderMinor {
				return fail(http.StatusBadRequest, "cod_limit", "this order is too large for cash on delivery, please pay with M-Pesa")
			}
		} else {
			if _, ok := mpesa.WholeShillings(totals.Total); !ok {
				return fail(http.StatusBadRequest, "bad_amount", "this order total cannot be paid with M-Pesa, contact support")
			}
		}

		expires := time.Now().Add(time.Duration(h.d.Cfg.MpesaReservationMinutes) * time.Minute)
		if req.PaymentMethod == "cod" {
			expires = time.Now().Add(time.Duration(h.d.Cfg.CODReservationHours) * time.Hour)
		}

		var orderID, orderNumber string
		if err := tx.QueryRow(c, `
			INSERT INTO orders (order_number, customer_id, address_id, idempotency_key, subtotal, discount_amount, delivery_fee,
			                    total_amount, payment_method, coupon_id)
			VALUES ('SD-' || nextval('order_number_seq'), $1, $2, NULLIF($3,''), $4, $5, $6, $7, $8::payment_method, NULLIF($9,'')::uuid)
			RETURNING id, order_number`,
			userID, req.AddressID, idemKey, totals.Subtotal, totals.Discount, totals.DeliveryFee, totals.Total, req.PaymentMethod, couponID).
			Scan(&orderID, &orderNumber); err != nil {
			return err
		}

		for _, l := range lines {
			var itemID string
			if err := tx.QueryRow(c, `
				INSERT INTO order_items (order_id, product_id, variant_id, product_name_snapshot, variation_snapshot, sku_snapshot,
				                         quantity, unit_price, unit_cost, total_price)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
				orderID, l.productID, l.variantID, l.name, l.attrs, l.sku, l.qty, l.price, l.cost, l.price*int64(l.qty)).Scan(&itemID); err != nil {
				return err
			}
			if err := inventory.Reserve(c, tx, itemID, l.variantID, l.qty, expires, userID); err != nil {
				if errors.Is(err, inventory.ErrInsufficientStock) {
					return fail(http.StatusConflict, "insufficient_stock", fmt.Sprintf("%s: not enough stock for the quantity in your cart", l.name))
				}
				return err
			}
		}

		if _, err := tx.Exec(c, `INSERT INTO payments (order_id, payment_method, amount, phone) VALUES ($1, $2::payment_method, $3, $4)`,
			orderID, req.PaymentMethod, totals.Total, payPhone); err != nil {
			return err
		}
		if _, err := tx.Exec(c, `INSERT INTO order_status_history (order_id, new_status, changed_by, notes) VALUES ($1,'pending_confirmation',$2,'Order placed')`,
			orderID, userID); err != nil {
			return err
		}
		if couponID != "" {
			if _, err := tx.Exec(c, `INSERT INTO coupon_redemptions (coupon_id, user_id, order_id, discount_amount) VALUES ($1,$2,$3,$4)`,
				couponID, userID, orderID, totals.Discount); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(c, `UPDATE carts SET status = 'converted', updated_at = now() WHERE id = $1`, cartID); err != nil {
			return err
		}
		if err := notifications.Enqueue(c, tx, userID, notifications.InApp, "Order placed",
			fmt.Sprintf("We received order %s. Total KSh %d.", orderNumber, totals.Total/100)); err != nil {
			return err
		}

		next := "await_confirmation"
		if req.PaymentMethod == "mpesa" {
			next = "pay_with_mpesa"
		}
		result = gin.H{"id": orderID, "order_number": orderNumber, "subtotal": totals.Subtotal, "discount": totals.Discount,
			"delivery_fee": totals.DeliveryFee, "total": totals.Total, "payment_method": req.PaymentMethod, "next": next,
			"reservation_expires_at": expires}
		return nil
	})
	if err != nil {
		if database.IsUniqueViolation(err, "orders_customer_id_idempotency_key_key") {
			// two simultaneous submits with the same key: return the winner
			if existing, e := h.orderSummary(c, userID, idemKey); e == nil {
				httpx.OK(c, existing)
				return
			}
		}
		writeErr(c, h, err)
		return
	}
	httpx.Created(c, result)
}

func (h *Handler) orderSummary(c *gin.Context, userID, idemKey string) (gin.H, error) {
	var id, num, method string
	var subtotal, discount, fee, total int64
	err := h.d.DB.QueryRow(c, `SELECT id, order_number, payment_method::text, subtotal, discount_amount, delivery_fee, total_amount
		FROM orders WHERE customer_id = $1 AND idempotency_key = $2`, userID, idemKey).Scan(&id, &num, &method, &subtotal, &discount, &fee, &total)
	if err != nil {
		return nil, err
	}
	return gin.H{"id": id, "order_number": num, "subtotal": subtotal, "discount": discount, "delivery_fee": fee, "total": total,
		"payment_method": method, "duplicate": true}, nil
}

// deliveryFee finds the most specific active zone: an exact area match wins over the town-wide row.
func deliveryFee(c *gin.Context, tx pgx.Tx, town string, estate *string) (int64, error) {
	area := ""
	if estate != nil {
		area = *estate
	}
	var free bool
	var fee int64
	err := tx.QueryRow(c, `SELECT is_free_delivery, delivery_fee FROM delivery_zones
		WHERE lower(town) = lower($1) AND is_active AND (area_name = '' OR lower(area_name) = lower($2))
		ORDER BY (area_name <> '') DESC LIMIT 1`, town, area).Scan(&free, &fee)
	if database.IsNotFound(err) {
		return 0, fail(http.StatusBadRequest, "unsupported_area", "we do not deliver to "+town+" yet")
	}
	if err != nil {
		return 0, err
	}
	return pricing.DeliveryFee(free, fee), nil
}

func loadCoupon(c *gin.Context, tx pgx.Tx, code, userID string) (*pricing.Coupon, string, error) {
	var id, kind string
	var value, minOrder, maxDisc int64
	var limit *int
	err := tx.QueryRow(c, `SELECT id, discount_type, discount_value, minimum_order_amount, COALESCE(maximum_discount,0), usage_limit
		FROM coupons WHERE upper(code) = upper($1) AND is_active
		  AND (starts_at IS NULL OR starts_at <= now()) AND (expires_at IS NULL OR expires_at > now())
		FOR UPDATE`, code).Scan(&id, &kind, &value, &minOrder, &maxDisc, &limit)
	if database.IsNotFound(err) {
		return nil, "", fail(http.StatusBadRequest, "bad_coupon", "that coupon is not valid")
	}
	if err != nil {
		return nil, "", err
	}
	var used int
	if err := tx.QueryRow(c, `SELECT COUNT(*) FROM coupon_redemptions r JOIN orders o ON o.id = r.order_id
		WHERE r.coupon_id = $1 AND o.order_status <> 'cancelled'`, id).Scan(&used); err != nil {
		return nil, "", err
	}
	if limit != nil && used >= *limit {
		return nil, "", fail(http.StatusBadRequest, "coupon_used_up", "that coupon has been fully used")
	}
	var byUser int
	if err := tx.QueryRow(c, `SELECT COUNT(*) FROM coupon_redemptions r JOIN orders o ON o.id = r.order_id
		WHERE r.coupon_id = $1 AND r.user_id = $2 AND o.order_status <> 'cancelled'`, id, userID).Scan(&byUser); err != nil {
		return nil, "", err
	}
	if byUser > 0 {
		return nil, "", fail(http.StatusBadRequest, "coupon_used", "you have already used that coupon")
	}
	return &pricing.Coupon{Type: kind, Value: value, MinimumOrder: minOrder, MaxDiscount: maxDisc}, id, nil
}
