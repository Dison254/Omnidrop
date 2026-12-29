package orders

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/sparkdrop/backend/internal/audit"
	"github.com/sparkdrop/backend/internal/core/orderstatus"
	"github.com/sparkdrop/backend/internal/database"
	"github.com/sparkdrop/backend/internal/deps"
	"github.com/sparkdrop/backend/internal/httpx"
	"github.com/sparkdrop/backend/internal/modules/inventory"
	"github.com/sparkdrop/backend/internal/modules/notifications"
)

type Handler struct{ d *deps.Deps }

func NewHandler(d *deps.Deps) *Handler { return &Handler{d} }

func (h *Handler) RegisterCustomer(g *gin.RouterGroup) {
	g.POST("/orders", h.create)
	g.GET("/orders", h.list)
	g.GET("/orders/:id", h.get)
	g.POST("/orders/:id/cancel", h.cancel)
	g.GET("/orders/:id/tracking", h.tracking)
	g.GET("/delivery/quote", h.quote)
}

func (h *Handler) RegisterAdmin(g *gin.RouterGroup) {
	g.GET("/orders", h.adminList)
	g.GET("/orders/:id", h.adminGet)
	g.POST("/orders/:id/status", h.adminStatus)
	g.GET("/analytics/summary", h.analytics)
}

// quote shows the delivery fee for a saved address before checkout.
func (h *Handler) quote(c *gin.Context) {
	var town string
	var estate *string
	if err := h.d.DB.QueryRow(c, `SELECT town, estate FROM addresses WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
		c.Query("address_id"), httpx.UserID(c)).Scan(&town, &estate); err != nil {
		httpx.NotFound(c, "address")
		return
	}
	tx, err := h.d.DB.Begin(c)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer tx.Rollback(c)
	fee, err := deliveryFee(c, tx, town, estate)
	if err != nil {
		writeErr(c, h, err)
		return
	}
	httpx.OK(c, gin.H{"delivery_fee": fee, "free": fee == 0})
}

func (h *Handler) list(c *gin.Context) {
	page, per := paging(c)
	rows, err := h.d.DB.Query(c, `SELECT id, order_number, order_status::text, payment_status::text, payment_method::text, total_amount, created_at,
		(SELECT COUNT(*) FROM order_items WHERE order_id = orders.id)
		FROM orders WHERE customer_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`, httpx.UserID(c), per, (page-1)*per)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, num, os, ps, pm string
		var total, items int64
		var at time.Time
		if err := rows.Scan(&id, &num, &os, &ps, &pm, &total, &at, &items); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{"id": id, "order_number": num, "order_status": os, "payment_status": ps, "payment_method": pm,
			"total": total, "item_count": items, "created_at": at})
	}
	httpx.OK(c, gin.H{"items": out, "page": page, "per_page": per})
}

func paging(c *gin.Context) (int, int) {
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	per, _ := strconv.Atoi(c.DefaultQuery("per_page", "20"))
	if page < 1 {
		page = 1
	}
	if per < 1 || per > 100 {
		per = 20
	}
	return page, per
}

// detail loads an order. customerID "" means admin access (no ownership filter).
func (h *Handler) detail(c *gin.Context, orderID, customerID string) (gin.H, error) {
	var id, num, os, ps, pm string
	var cust, name, phoneNum string
	var subtotal, discount, fee, total int64
	var cancelReason *string
	var created time.Time
	var town, label string
	var estate, street, landmark *string
	err := h.d.DB.QueryRow(c, `
		SELECT o.id, o.order_number, o.order_status::text, o.payment_status::text, o.payment_method::text, o.subtotal, o.discount_amount,
		       o.delivery_fee, o.total_amount, o.cancellation_reason, o.created_at, u.id, u.full_name, u.phone,
		       a.town, a.address_label, a.estate, a.street, a.landmark
		  FROM orders o JOIN users u ON u.id = o.customer_id JOIN addresses a ON a.id = o.address_id
		 WHERE o.id = $1 AND ($2 = '' OR o.customer_id::text = $2)`, orderID, customerID).
		Scan(&id, &num, &os, &ps, &pm, &subtotal, &discount, &fee, &total, &cancelReason, &created, &cust, &name, &phoneNum, &town, &label, &estate, &street, &landmark)
	if err != nil {
		return nil, err
	}
	items := []gin.H{}
	ir, err := h.d.DB.Query(c, `SELECT id, product_id, variant_id, product_name_snapshot, variation_snapshot, sku_snapshot, quantity, unit_price, total_price
		FROM order_items WHERE order_id = $1 ORDER BY id`, id)
	if err != nil {
		return nil, err
	}
	for ir.Next() {
		var iid, pid, vid, pname, sku string
		var attrs []byte
		var qty int
		var unit, line int64
		if err := ir.Scan(&iid, &pid, &vid, &pname, &attrs, &sku, &qty, &unit, &line); err != nil {
			ir.Close()
			return nil, err
		}
		items = append(items, gin.H{"id": iid, "product_id": pid, "variant_id": vid, "name": pname, "attributes": json.RawMessage(attrs),
			"sku": sku, "quantity": qty, "unit_price": unit, "total_price": line})
	}
	ir.Close()

	history := []gin.H{}
	hr, err := h.d.DB.Query(c, `SELECT new_status::text, notes, created_at FROM order_status_history WHERE order_id = $1 ORDER BY created_at, id`, id)
	if err != nil {
		return nil, err
	}
	for hr.Next() {
		var s string
		var notes *string
		var at time.Time
		if err := hr.Scan(&s, &notes, &at); err != nil {
			hr.Close()
			return nil, err
		}
		history = append(history, gin.H{"status": s, "notes": notes, "at": at})
	}
	hr.Close()

	out := gin.H{"id": id, "order_number": num, "order_status": os, "payment_status": ps, "payment_method": pm,
		"subtotal": subtotal, "discount": discount, "delivery_fee": fee, "total": total, "cancellation_reason": cancelReason,
		"created_at": created, "items": items, "history": history,
		"address": gin.H{"label": label, "town": town, "estate": estate, "street": street, "landmark": landmark}}
	if customerID == "" {
		out["customer"] = gin.H{"id": cust, "name": name, "phone": phoneNum}
	}
	return out, nil
}

func (h *Handler) get(c *gin.Context) {
	out, err := h.detail(c, c.Param("id"), httpx.UserID(c))
	if err != nil {
		httpx.NotFound(c, "order")
		return
	}
	httpx.OK(c, out)
}

func (h *Handler) adminGet(c *gin.Context) {
	out, err := h.detail(c, c.Param("id"), "")
	if err != nil {
		httpx.NotFound(c, "order")
		return
	}
	httpx.OK(c, out)
}

// tracking exposes status history and, only while the order is out for delivery, the rider and
// last known position. A customer can only see their own orders (blueprint 10.4).
func (h *Handler) tracking(c *gin.Context) {
	var id, status string
	err := h.d.DB.QueryRow(c, `SELECT id, order_status::text FROM orders WHERE id = $1 AND customer_id = $2`, c.Param("id"), httpx.UserID(c)).Scan(&id, &status)
	if err != nil {
		httpx.NotFound(c, "order")
		return
	}
	out := gin.H{"order_status": status, "live": false}
	hr, err := h.d.DB.Query(c, `SELECT new_status::text, created_at FROM order_status_history WHERE order_id = $1 ORDER BY created_at, id`, id)
	if err == nil {
		hist := []gin.H{}
		for hr.Next() {
			var s string
			var at time.Time
			if hr.Scan(&s, &at) == nil {
				hist = append(hist, gin.H{"status": s, "at": at})
			}
		}
		hr.Close()
		out["history"] = hist
	}
	if status == string(orderstatus.OutForDelivery) {
		var riderName, riderPhone string
		var lat, lng *float64
		var at *time.Time
		err := h.d.DB.QueryRow(c, `
			SELECT u.full_name, r.phone_number, l.latitude, l.longitude, l.recorded_at
			  FROM deliveries d JOIN riders r ON r.id = d.rider_id JOIN users u ON u.id = r.user_id
			  LEFT JOIN LATERAL (SELECT latitude, longitude, recorded_at FROM rider_locations WHERE delivery_id = d.id ORDER BY recorded_at DESC LIMIT 1) l ON true
			 WHERE d.order_id = $1 AND d.delivery_status = 'out_for_delivery'`, id).Scan(&riderName, &riderPhone, &lat, &lng, &at)
		if err == nil {
			out["live"] = true
			out["rider"] = gin.H{"name": riderName, "phone": riderPhone}
			if lat != nil {
				out["location"] = gin.H{"latitude": *lat, "longitude": *lng, "recorded_at": at}
			}
		}
	}
	httpx.OK(c, out)
}

type cancelReq struct {
	Reason string `json:"reason" binding:"required,min=3,max=300"`
}

func (h *Handler) cancel(c *gin.Context) {
	var req cancelReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "tell us why you are cancelling (3-300 characters)")
		return
	}
	userID := httpx.UserID(c)
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		var status string
		if err := tx.QueryRow(c, `SELECT order_status::text FROM orders WHERE id = $1 AND customer_id = $2 FOR UPDATE`, c.Param("id"), userID).Scan(&status); err != nil {
			return fail(http.StatusNotFound, "not_found", "order not found")
		}
		if !orderstatus.CustomerCanCancel(orderstatus.Status(status)) {
			return fail(http.StatusConflict, "not_cancellable", "this order is already on its way or finished; contact support to request a cancellation")
		}
		return CancelOrderTx(c, tx, c.Param("id"), userID, req.Reason)
	})
	if err != nil {
		writeErr(c, h, err)
		return
	}
	httpx.OK(c, gin.H{"cancelled": true})
}

// CancelOrderTx releases stock, closes unpaid payments, queues a refund request for paid ones, and records history.
// The caller has already locked the order row and checked the transition is allowed.
func CancelOrderTx(ctx context.Context, tx pgx.Tx, orderID, actor, reason string) error {
	var prev, payStatus, customer string
	if err := tx.QueryRow(ctx, `SELECT order_status::text, payment_status::text, customer_id FROM orders WHERE id = $1`, orderID).Scan(&prev, &payStatus, &customer); err != nil {
		return err
	}
	if _, err := inventory.ReleaseOrder(ctx, tx, orderID, actor, "released"); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE orders SET order_status = 'cancelled', cancellation_reason = $2,
		payment_status = CASE WHEN payment_status = 'pending' THEN 'cancelled' ELSE payment_status END, updated_at = now() WHERE id = $1`, orderID, reason); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE payments SET status = 'cancelled', updated_at = now() WHERE order_id = $1 AND status = 'pending'`, orderID); err != nil {
		return err
	}
	if payStatus == "paid" {
		// Refund is a manual M-Pesa reversal for now (open question in the blueprint); admins work this queue.
		if _, err := tx.Exec(ctx, `INSERT INTO refunds (payment_id, amount, reason)
			SELECT id, amount, $2 FROM payments WHERE order_id = $1 AND status = 'paid'`, orderID, "Order cancelled: "+reason); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE deliveries SET delivery_status = 'cancelled' WHERE order_id = $1 AND delivery_status NOT IN ('delivered','cancelled')`, orderID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO order_status_history (order_id, previous_status, new_status, changed_by, notes)
		VALUES ($1, $2::order_status, 'cancelled', $3, $4)`, orderID, prev, actor, reason); err != nil {
		return err
	}
	return notifications.Enqueue(ctx, tx, customer, notifications.InApp, "Order cancelled", "Your order was cancelled. "+reason)
}

// ---------- admin ----------

func (h *Handler) adminList(c *gin.Context) {
	page, per := paging(c)
	where := "1=1"
	args := []any{per, (page - 1) * per}
	if s := c.Query("status"); s != "" {
		if !orderstatus.Valid(orderstatus.Status(s)) {
			httpx.BadRequest(c, "unknown status")
			return
		}
		args = append(args, s)
		where = "o.order_status = $3::order_status"
	}
	rows, err := h.d.DB.Query(c, `SELECT o.id, o.order_number, o.order_status::text, o.payment_status::text, o.payment_method::text,
		o.total_amount, o.created_at, u.full_name, u.phone, a.town
		FROM orders o JOIN users u ON u.id = o.customer_id JOIN addresses a ON a.id = o.address_id
		WHERE `+where+` ORDER BY o.created_at DESC LIMIT $1 OFFSET $2`, args...)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, num, os, ps, pm, name, ph, town string
		var total int64
		var at time.Time
		if err := rows.Scan(&id, &num, &os, &ps, &pm, &total, &at, &name, &ph, &town); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{"id": id, "order_number": num, "order_status": os, "payment_status": ps, "payment_method": pm,
			"total": total, "created_at": at, "customer": gin.H{"name": name, "phone": ph}, "town": town})
	}
	httpx.OK(c, gin.H{"items": out, "page": page, "per_page": per})
}

type statusReq struct {
	Status string `json:"status" binding:"required,oneof=confirmed processing ready_for_dispatch cancelled"`
	Notes  string `json:"notes" binding:"max=300"`
}

// adminStatus moves an order through the office-side steps. rider_assigned, out_for_delivery and delivered
// are driven by the delivery workflow (assignment, rider dispatch, OTP) and can't be set by hand here.
func (h *Handler) adminStatus(c *gin.Context) {
	var req statusReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "status must be confirmed, processing, ready_for_dispatch or cancelled")
		return
	}
	to := orderstatus.Status(req.Status)
	adminID := httpx.UserID(c)
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		var from, pay, method, customer string
		if err := tx.QueryRow(c, `SELECT order_status::text, payment_status::text, payment_method::text, customer_id FROM orders WHERE id = $1 FOR UPDATE`,
			c.Param("id")).Scan(&from, &pay, &method, &customer); err != nil {
			return fail(http.StatusNotFound, "not_found", "order not found")
		}
		if !orderstatus.CanTransition(orderstatus.Status(from), to) {
			return fail(http.StatusConflict, "bad_transition", "cannot move an order from "+strings.ReplaceAll(from, "_", " ")+" to "+strings.ReplaceAll(req.Status, "_", " "))
		}
		if to == orderstatus.Confirmed && method == "mpesa" && pay != "paid" {
			return fail(http.StatusConflict, "unpaid", "this M-Pesa order has not been paid yet")
		}
		if to == orderstatus.Cancelled {
			if err := CancelOrderTx(c, tx, c.Param("id"), adminID, orDefault(req.Notes, "Cancelled by store")); err != nil {
				return err
			}
		} else {
			if _, err := tx.Exec(c, `UPDATE orders SET order_status = $2::order_status, updated_at = now() WHERE id = $1`, c.Param("id"), req.Status); err != nil {
				return err
			}
			if _, err := tx.Exec(c, `INSERT INTO order_status_history (order_id, previous_status, new_status, changed_by, notes) VALUES ($1,$2::order_status,$3::order_status,$4,NULLIF($5,''))`,
				c.Param("id"), from, req.Status, adminID, req.Notes); err != nil {
				return err
			}
			if to == orderstatus.ReadyForDispatch {
				if _, err := tx.Exec(c, `INSERT INTO deliveries (order_id) VALUES ($1) ON CONFLICT (order_id) DO NOTHING`, c.Param("id")); err != nil {
					return err
				}
			}
			if err := notifications.Enqueue(c, tx, customer, notifications.InApp, "Order update", "Your order is now "+strings.ReplaceAll(req.Status, "_", " ")+"."); err != nil {
				return err
			}
		}
		return audit.Log(c, tx, adminID, "order.status", "order", c.Param("id"), gin.H{"from": from, "to": req.Status})
	})
	if err != nil {
		writeErr(c, h, err)
		return
	}
	httpx.OK(c, gin.H{"status": req.Status})
}

func orDefault(s, d string) string {
	if strings.TrimSpace(s) == "" {
		return d
	}
	return s
}

// analytics: blueprint module 16. Profit = revenue - cost of goods - discounts - refunds - rider commissions on delivered orders.
func (h *Handler) analytics(c *gin.Context) {
	days, _ := strconv.Atoi(c.DefaultQuery("days", "30"))
	if days < 1 || days > 365 {
		days = 30
	}
	var orders, pending, completed, cancelled, lowStock int64
	var revenue, cogs, discounts, deliveryExpense, refunds, inventoryValue int64
	q := func(sql string, dest ...any) error { return h.d.DB.QueryRow(c, sql, days).Scan(dest...) }
	err := q(`SELECT COUNT(*),
	                 COUNT(*) FILTER (WHERE order_status IN ('pending_confirmation','confirmed','processing','ready_for_dispatch','rider_assigned','out_for_delivery')),
	                 COUNT(*) FILTER (WHERE order_status = 'delivered'),
	                 COUNT(*) FILTER (WHERE order_status = 'cancelled')
	            FROM orders WHERE created_at > now() - make_interval(days => $1)`, &orders, &pending, &completed, &cancelled)
	if err == nil {
		err = q(`SELECT COALESCE(SUM(o.subtotal - o.discount_amount + o.delivery_fee),0), COALESCE(SUM(o.discount_amount),0)
		           FROM orders o WHERE o.order_status = 'delivered' AND o.created_at > now() - make_interval(days => $1)`, &revenue, &discounts)
	}
	if err == nil {
		err = q(`SELECT COALESCE(SUM(oi.unit_cost * oi.quantity),0) FROM order_items oi JOIN orders o ON o.id = oi.order_id
		          WHERE o.order_status = 'delivered' AND o.created_at > now() - make_interval(days => $1)`, &cogs)
	}
	if err == nil {
		err = q(`SELECT COALESCE(SUM(re.commission_amount),0) FROM rider_earnings re JOIN deliveries d ON d.id = re.delivery_id
		          WHERE d.delivered_at > now() - make_interval(days => $1)`, &deliveryExpense)
	}
	if err == nil {
		err = q(`SELECT COALESCE(SUM(amount),0) FROM refunds WHERE created_at > now() - make_interval(days => $1)`, &refunds)
	}
	if err == nil {
		err = q(`SELECT COALESCE(SUM(cost_price * stock_quantity),0), COUNT(*) FILTER (WHERE stock_quantity - reserved_quantity <= low_stock_threshold)
		           FROM product_variants WHERE is_active AND $1::int > 0`, &inventoryValue, &lowStock)
	}
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.OK(c, gin.H{"days": days, "total_orders": orders, "pending_orders": pending, "completed_orders": completed, "cancelled_orders": cancelled,
		"revenue": revenue, "discounts_given": discounts, "cost_of_goods": cogs, "rider_commissions": deliveryExpense, "refunds": refunds,
		"estimated_profit": revenue - cogs - deliveryExpense - refunds, "inventory_value": inventoryValue, "low_stock_variants": lowStock,
		"note": "profit counts delivered orders only; delivery fees are included in revenue"})
}
