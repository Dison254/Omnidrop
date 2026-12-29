package deliveries

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/sparkdrop/backend/internal/core/otp"
	"github.com/sparkdrop/backend/internal/core/phone"
	"github.com/sparkdrop/backend/internal/database"
	"github.com/sparkdrop/backend/internal/deps"
	"github.com/sparkdrop/backend/internal/httpx"
	"github.com/sparkdrop/backend/internal/integrations/supabase"
	"github.com/sparkdrop/backend/internal/middleware"
	"github.com/sparkdrop/backend/internal/modules/inventory"
	"github.com/sparkdrop/backend/internal/modules/notifications"
)

type Handler struct{ d *deps.Deps }

func NewHandler(d *deps.Deps) *Handler { return &Handler{d} }

func (h *Handler) RegisterPublic(g *gin.RouterGroup) {
	g.POST("/rider/register", middleware.RateLimit(10, 3), h.registerRider)
}

func (h *Handler) RegisterRider(g *gin.RouterGroup) {
	g.GET("/rider/me", h.me)
	g.PUT("/rider/availability", h.setAvailability)
	g.POST("/rider/documents", h.addDocument)
	g.GET("/rider/deliveries", h.myDeliveries)
	g.POST("/rider/deliveries/:id/accept", h.accept)
	g.POST("/rider/deliveries/:id/reject", h.reject)
	g.POST("/rider/deliveries/:id/dispatch", h.dispatch)
	g.POST("/rider/deliveries/:id/location", h.location)
	g.POST("/rider/deliveries/:id/cod", h.codCollection)
	g.POST("/rider/deliveries/:id/verify-otp", h.verifyOTP)
	g.GET("/rider/earnings", h.earnings)
}

type bizErr struct {
	status int
	code   string
	msg    string
}

func (e *bizErr) Error() string              { return e.msg }
func biz(status int, code, msg string) error { return &bizErr{status, code, msg} }

func (h *Handler) fail(c *gin.Context, err error) {
	var be *bizErr
	if errors.As(err, &be) {
		httpx.Fail(c, be.status, be.code, be.msg)
		return
	}
	httpx.Internal(c, h.d.Log, err)
}

// approvedRider returns the riders.id for the signed-in user, only if the rider has been approved.
func (h *Handler) approvedRider(ctx context.Context, userID string) (string, error) {
	var id, approval string
	if err := h.d.DB.QueryRow(ctx, `SELECT id, approval_status::text FROM riders WHERE user_id = $1`, userID).Scan(&id, &approval); err != nil {
		return "", biz(http.StatusForbidden, "not_a_rider", "no rider profile for this account")
	}
	if approval != "approved" {
		return "", biz(http.StatusForbidden, "not_approved", "your rider application is still "+approval)
	}
	return id, nil
}

func (h *Handler) registerRider(c *gin.Context) {
	var req struct {
		FullName    string `json:"full_name" binding:"required,min=2,max=120"`
		Phone       string `json:"phone" binding:"required"`
		Email       string `json:"email" binding:"omitempty,email"`
		Password    string `json:"password" binding:"required,min=8,max=128"`
		VehicleType string `json:"vehicle_type" binding:"required,oneof=motorbike bicycle car van foot"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "name, phone, password (min 8) and vehicle type are required")
		return
	}
	ph, err := phone.Normalize(req.Phone)
	if err != nil {
		httpx.BadRequest(c, "enter a valid Kenyan mobile number")
		return
	}
	if !h.d.Supabase.AdminConfigured() {
		httpx.Fail(c, http.StatusServiceUnavailable, "auth_unavailable", "Supabase Auth admin credentials are not configured")
		return
	}
	authUser, err := h.d.Supabase.CreateAdminUser(c.Request.Context(), supabase.CreateUserInput{
		Email:        req.Email,
		Phone:        "+" + ph,
		Password:     req.Password,
		EmailConfirm: req.Email != "",
		PhoneConfirm: false,
		UserMetadata: map[string]any{"full_name": req.FullName, "phone": ph},
		AppMetadata:  map[string]any{"role": "rider"},
	})
	if err != nil {
		var apiErr *supabase.APIError
		if errors.As(err, &apiErr) && (apiErr.Status == http.StatusUnprocessableEntity || apiErr.Status == http.StatusConflict) {
			httpx.Conflict(c, "already_registered", "an account with this phone or email already exists")
			return
		}
		httpx.Internal(c, h.d.Log, err)
		return
	}
	err = database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		var uid string
		if err := tx.QueryRow(c, `INSERT INTO users (auth_id, full_name, email, phone, role) VALUES ($1, $2, NULLIF($3,''), $4, 'rider') RETURNING id`,
			authUser.ID, req.FullName, req.Email, ph).Scan(&uid); err != nil {
			return err
		}
		_, err := tx.Exec(c, `INSERT INTO riders (user_id, phone_number, vehicle_type) VALUES ($1,$2,$3)`, uid, ph, req.VehicleType)
		return err
	})
	if err != nil {
		_ = h.d.Supabase.DeleteAdminUser(c.Request.Context(), authUser.ID)
		if database.IsUniqueViolation(err, "") {
			httpx.Conflict(c, "already_registered", "an account with this phone or email already exists")
			return
		}
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.Created(c, gin.H{"status": "pending", "message": "Application received. You can sign in once the store approves you."})
}

func (h *Handler) me(c *gin.Context) {
	var id, approval, avail, vehicle, name string
	var commission int64
	err := h.d.DB.QueryRow(c, `SELECT r.id, r.approval_status::text, r.availability_status::text, COALESCE(r.vehicle_type,''), u.full_name, r.commission_per_delivery
		FROM riders r JOIN users u ON u.id = r.user_id WHERE r.user_id = $1`, httpx.UserID(c)).Scan(&id, &approval, &avail, &vehicle, &name, &commission)
	if err != nil {
		httpx.NotFound(c, "rider profile")
		return
	}
	httpx.OK(c, gin.H{"id": id, "name": name, "approval_status": approval, "availability_status": avail, "vehicle_type": vehicle, "commission_per_delivery": commission})
}

func (h *Handler) setAvailability(c *gin.Context) {
	var req struct {
		Status string `json:"status" binding:"required,oneof=available offline"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "status must be available or offline")
		return
	}
	rid, err := h.approvedRider(c, httpx.UserID(c))
	if err != nil {
		h.fail(c, err)
		return
	}
	if _, err := h.d.DB.Exec(c, `UPDATE riders SET availability_status = $2::availability_status WHERE id = $1`, rid, req.Status); err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.OK(c, gin.H{"availability_status": req.Status})
}

func (h *Handler) addDocument(c *gin.Context) {
	var req struct {
		Type string `json:"document_type" binding:"required,oneof=national_id driving_licence vehicle_registration insurance photo"`
		URL  string `json:"document_url" binding:"required,url"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "document_type and a valid document_url are required")
		return
	}
	_, err := h.d.DB.Exec(c, `INSERT INTO rider_documents (rider_id, document_type, document_url)
		SELECT id, $2, $3 FROM riders WHERE user_id = $1`, httpx.UserID(c), req.Type, req.URL)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.Created(c, gin.H{"uploaded": true})
}

func (h *Handler) myDeliveries(c *gin.Context) {
	rid, err := h.approvedRider(c, httpx.UserID(c))
	if err != nil {
		h.fail(c, err)
		return
	}
	rows, err := h.d.DB.Query(c, `
		SELECT d.id, d.delivery_status::text, o.order_number, o.payment_method::text, o.total_amount, u.full_name, u.phone,
		       a.town, a.estate, a.street, a.landmark, a.latitude, a.longitude,
		       (SELECT COUNT(*) FROM order_items WHERE order_id = o.id)
		  FROM deliveries d JOIN orders o ON o.id = d.order_id JOIN users u ON u.id = o.customer_id JOIN addresses a ON a.id = o.address_id
		 WHERE d.rider_id = $1 AND d.delivery_status IN ('assigned','accepted','out_for_delivery')
		 ORDER BY d.created_at`, rid)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, status, num, method, cust, custPhone, town string
		var total, items int64
		var estate, street, landmark *string
		var lat, lng *float64
		if err := rows.Scan(&id, &status, &num, &method, &total, &cust, &custPhone, &town, &estate, &street, &landmark, &lat, &lng, &items); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		row := gin.H{"id": id, "status": status, "order_number": num, "payment_method": method, "item_count": items,
			"customer": gin.H{"name": cust, "phone": custPhone},
			"address":  gin.H{"town": town, "estate": estate, "street": street, "landmark": landmark, "latitude": lat, "longitude": lng}}
		if method == "cod" {
			row["collect_amount"] = total // riders only need the amount when they must collect cash
		}
		out = append(out, row)
	}
	httpx.OK(c, out)
}

func (h *Handler) accept(c *gin.Context) {
	rid, err := h.approvedRider(c, httpx.UserID(c))
	if err != nil {
		h.fail(c, err)
		return
	}
	err = database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		tag, err := tx.Exec(c, `UPDATE deliveries SET delivery_status = 'accepted' WHERE id = $1 AND rider_id = $2 AND delivery_status = 'assigned'`, c.Param("id"), rid)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return biz(http.StatusConflict, "not_assignable", "this delivery is not waiting for you to accept")
		}
		_, err = tx.Exec(c, `UPDATE rider_assignments SET assignment_status = 'accepted', accepted_at = now()
			WHERE delivery_id = $1 AND rider_id = $2 AND assignment_status = 'offered'`, c.Param("id"), rid)
		return err
	})
	if err != nil {
		h.fail(c, err)
		return
	}
	httpx.OK(c, gin.H{"status": "accepted"})
}

// reject sends the order back to the dispatch queue so an admin (or auto-assign) can pick someone else.
func (h *Handler) reject(c *gin.Context) {
	rid, err := h.approvedRider(c, httpx.UserID(c))
	if err != nil {
		h.fail(c, err)
		return
	}
	err = database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		var orderID string
		if err := tx.QueryRow(c, `UPDATE deliveries SET delivery_status = 'pending', rider_id = NULL
			WHERE id = $1 AND rider_id = $2 AND delivery_status IN ('assigned','accepted') RETURNING order_id`, c.Param("id"), rid).Scan(&orderID); err != nil {
			return biz(http.StatusConflict, "not_rejectable", "you can only reject a delivery before dispatching it")
		}
		if _, err := tx.Exec(c, `UPDATE rider_assignments SET assignment_status = 'rejected' WHERE delivery_id = $1 AND rider_id = $2 AND assignment_status IN ('offered','accepted')`, c.Param("id"), rid); err != nil {
			return err
		}
		if _, err := tx.Exec(c, `UPDATE orders SET order_status = 'ready_for_dispatch', updated_at = now() WHERE id = $1 AND order_status = 'rider_assigned'`, orderID); err != nil {
			return err
		}
		_, err := tx.Exec(c, `INSERT INTO order_status_history (order_id, previous_status, new_status, changed_by, notes)
			VALUES ($1,'rider_assigned','ready_for_dispatch',$2,'Rider rejected the delivery')`, orderID, httpx.UserID(c))
		return err
	})
	if err != nil {
		h.fail(c, err)
		return
	}
	httpx.OK(c, gin.H{"status": "rejected"})
}

// dispatch starts the delivery: generates the OTP (stored only as an HMAC), texts it to the customer,
// and from now on the customer can see the rider's live location.
func (h *Handler) dispatch(c *gin.Context) {
	rid, err := h.approvedRider(c, httpx.UserID(c))
	if err != nil {
		h.fail(c, err)
		return
	}
	err = database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		var orderID, customer, method string
		var total int64
		if err := tx.QueryRow(c, `SELECT d.order_id, o.customer_id, o.payment_method::text, o.total_amount
			FROM deliveries d JOIN orders o ON o.id = d.order_id
			WHERE d.id = $1 AND d.rider_id = $2 AND d.delivery_status = 'accepted' FOR UPDATE OF d`, c.Param("id"), rid).Scan(&orderID, &customer, &method, &total); err != nil {
			return biz(http.StatusConflict, "not_dispatchable", "accept the delivery first")
		}
		code, err := otp.Generate()
		if err != nil {
			return err
		}
		expires := time.Now().Add(time.Duration(h.d.Cfg.OTPTTLMinutes) * time.Minute)
		if _, err := tx.Exec(c, `UPDATE deliveries SET delivery_status = 'out_for_delivery', dispatched_at = now(), pickup_time = COALESCE(pickup_time, now()),
			otp_hash = $2, otp_expires_at = $3, otp_attempts = 0 WHERE id = $1`, c.Param("id"), otp.Hash(h.d.Cfg.OTPSecret, c.Param("id"), code), expires); err != nil {
			return err
		}
		if _, err := tx.Exec(c, `UPDATE orders SET order_status = 'out_for_delivery', updated_at = now() WHERE id = $1`, orderID); err != nil {
			return err
		}
		if _, err := tx.Exec(c, `INSERT INTO order_status_history (order_id, previous_status, new_status, changed_by) VALUES ($1,'rider_assigned','out_for_delivery',$2)`, orderID, httpx.UserID(c)); err != nil {
			return err
		}
		msg := "Your SparkDrop order is on its way. Give this code to the rider ONLY when you receive your items: " + code + "."
		if method == "cod" {
			msg += " Please have KSh " + money(total) + " ready."
		}
		if err := notifications.Enqueue(c, tx, customer, notifications.SMS, "Delivery code", msg); err != nil {
			return err
		}
		return notifications.Enqueue(c, tx, customer, notifications.InApp, "Out for delivery", "Your order is on its way. Track your rider live in the app.")
	})
	if err != nil {
		h.fail(c, err)
		return
	}
	httpx.OK(c, gin.H{"status": "out_for_delivery"})
}

// money formats minor units as whole shillings with thousands separators, e.g. 3500000 -> "35,000".
func money(minor int64) string {
	s := strconv.FormatInt(minor/100, 10)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return s
}

func (h *Handler) location(c *gin.Context) {
	var req struct {
		Latitude  float64 `json:"latitude" binding:"required,min=-90,max=90"`
		Longitude float64 `json:"longitude" binding:"required,min=-180,max=180"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "valid latitude and longitude are required")
		return
	}
	rid, err := h.approvedRider(c, httpx.UserID(c))
	if err != nil {
		h.fail(c, err)
		return
	}
	// Only recorded for the rider's own active delivery (blueprint 10.4); anything else is rejected.
	tag, err := h.d.DB.Exec(c, `INSERT INTO rider_locations (rider_id, delivery_id, latitude, longitude)
		SELECT $2, d.id, $3, $4 FROM deliveries d WHERE d.id = $1 AND d.rider_id = $2 AND d.delivery_status = 'out_for_delivery'`,
		c.Param("id"), rid, req.Latitude, req.Longitude)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Conflict(c, "not_active", "location is only shared during an active delivery")
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *Handler) codCollection(c *gin.Context) {
	var req struct {
		AmountCollected int64 `json:"amount_collected" binding:"required,min=1"` // minor units
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "amount_collected is required")
		return
	}
	rid, err := h.approvedRider(c, httpx.UserID(c))
	if err != nil {
		h.fail(c, err)
		return
	}
	err = database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		var orderID, method string
		var expected int64
		if err := tx.QueryRow(c, `SELECT o.id, o.payment_method::text, o.total_amount FROM deliveries d JOIN orders o ON o.id = d.order_id
			WHERE d.id = $1 AND d.rider_id = $2 AND d.delivery_status = 'out_for_delivery' FOR UPDATE OF d`, c.Param("id"), rid).Scan(&orderID, &method, &expected); err != nil {
			return biz(http.StatusConflict, "not_active", "this delivery is not in progress")
		}
		if method != "cod" {
			return biz(http.StatusConflict, "not_cod", "this order was not cash on delivery")
		}
		if req.AmountCollected < expected {
			return biz(http.StatusBadRequest, "short_payment", "the full amount must be collected before delivery")
		}
		tag, err := tx.Exec(c, `INSERT INTO cod_collections (order_id, rider_id, amount_expected, amount_collected) VALUES ($1,$2,$3,$4) ON CONFLICT (order_id) DO NOTHING`,
			orderID, rid, expected, req.AmountCollected)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return biz(http.StatusConflict, "already_recorded", "cash for this order was already recorded")
		}
		return nil
	})
	if err != nil {
		h.fail(c, err)
		return
	}
	httpx.OK(c, gin.H{"recorded": true})
}

// verifyOTP completes a delivery. A wrong code must still be counted, so the attempt counter is
// updated and committed before the error response is sent.
func (h *Handler) verifyOTP(c *gin.Context) {
	var req struct {
		Code string `json:"code" binding:"required,len=6"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "enter the 6-digit code from the customer")
		return
	}
	rid, err := h.approvedRider(c, httpx.UserID(c))
	if err != nil {
		h.fail(c, err)
		return
	}
	var outcome otp.Result
	err = database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		var orderID, method, hash string
		var expires time.Time
		var attempts int
		if err := tx.QueryRow(c, `SELECT d.order_id, o.payment_method::text, COALESCE(d.otp_hash,''), COALESCE(d.otp_expires_at, 'epoch'), d.otp_attempts
			FROM deliveries d JOIN orders o ON o.id = d.order_id
			WHERE d.id = $1 AND d.rider_id = $2 AND d.delivery_status = 'out_for_delivery' FOR UPDATE OF d`, c.Param("id"), rid).
			Scan(&orderID, &method, &hash, &expires, &attempts); err != nil {
			return biz(http.StatusConflict, "not_active", "this delivery is not in progress")
		}
		if method == "cod" {
			var n int
			if err := tx.QueryRow(c, `SELECT COUNT(*) FROM cod_collections WHERE order_id = $1`, orderID).Scan(&n); err != nil {
				return err
			}
			if n == 0 {
				return biz(http.StatusConflict, "cod_not_collected", "record the cash collection before confirming delivery")
			}
		}
		outcome = otp.Check(otp.State{Hash: hash, ExpiresAt: expires, Attempts: attempts}, time.Now(), h.d.Cfg.OTPSecret, c.Param("id"), req.Code)
		if outcome == otp.Wrong {
			_, err := tx.Exec(c, `UPDATE deliveries SET otp_attempts = otp_attempts + 1 WHERE id = $1`, c.Param("id"))
			return err
		}
		if outcome != otp.OK {
			return nil
		}
		return h.completeDelivery(c, tx, c.Param("id"), orderID, rid, method)
	})
	if err != nil {
		h.fail(c, err)
		return
	}
	switch outcome {
	case otp.OK:
		httpx.OK(c, gin.H{"status": "delivered"})
	case otp.Locked:
		httpx.Fail(c, http.StatusTooManyRequests, "otp_locked", "too many wrong codes; contact the store to resolve this delivery")
	case otp.Expired:
		httpx.Fail(c, http.StatusGone, "otp_expired", "the delivery code has expired; contact the store")
	default:
		httpx.Fail(c, http.StatusBadRequest, "wrong_otp", "that code is not correct")
	}
}

func (h *Handler) completeDelivery(ctx context.Context, tx pgx.Tx, deliveryID, orderID, riderID, method string) error {
	if _, err := tx.Exec(ctx, `UPDATE deliveries SET delivery_status = 'delivered', delivered_at = now(), otp_hash = NULL WHERE id = $1`, deliveryID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE orders SET order_status = 'delivered', payment_status = 'paid', updated_at = now() WHERE id = $1`, orderID); err != nil {
		return err
	}
	if method == "cod" {
		if _, err := tx.Exec(ctx, `UPDATE payments SET status = 'paid', provider_reference = 'COD', updated_at = now() WHERE order_id = $1 AND status <> 'paid'`, orderID); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO order_status_history (order_id, previous_status, new_status, notes)
		VALUES ($1,'out_for_delivery','delivered','Delivery code verified')`, orderID); err != nil {
		return err
	}
	if _, err := inventory.CommitOrder(ctx, tx, orderID, ""); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO rider_earnings (rider_id, delivery_id, commission_amount)
		SELECT $1, $2, commission_per_delivery FROM riders WHERE id = $1 ON CONFLICT (delivery_id) DO NOTHING`, riderID, deliveryID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO warranties (order_item_id, warranty_start, warranty_end, warranty_provider)
		SELECT oi.id, current_date, current_date + p.warranty_period_days, 'SparkDrop'
		  FROM order_items oi JOIN products p ON p.id = oi.product_id
		 WHERE oi.order_id = $1 AND p.warranty_period_days > 0 ON CONFLICT (order_item_id) DO NOTHING`, orderID); err != nil {
		return err
	}
	var customer string
	if err := tx.QueryRow(ctx, `SELECT customer_id FROM orders WHERE id = $1`, orderID).Scan(&customer); err != nil {
		return err
	}
	return notifications.Enqueue(ctx, tx, customer, notifications.InApp, "Delivered", "Your order was delivered. Enjoy! You can now review your items.")
}

func (h *Handler) earnings(c *gin.Context) {
	rid, err := h.approvedRider(c, httpx.UserID(c))
	if err != nil {
		h.fail(c, err)
		return
	}
	var total, unsettled, count int64
	if err := h.d.DB.QueryRow(c, `SELECT COALESCE(SUM(commission_amount),0), COALESCE(SUM(commission_amount) FILTER (WHERE settlement_status='unsettled'),0), COUNT(*)
		FROM rider_earnings WHERE rider_id = $1`, rid).Scan(&total, &unsettled, &count); err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.OK(c, gin.H{"deliveries": count, "total_earned": total, "unsettled": unsettled})
}
