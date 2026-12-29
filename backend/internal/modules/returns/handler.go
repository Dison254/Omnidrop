// Package returns implements PRD Module 11: returns, replacements, refunds, warranty claims, and repair requests.
package returns

import (
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/sparkdrop/backend/internal/audit"
	"github.com/sparkdrop/backend/internal/database"
	"github.com/sparkdrop/backend/internal/deps"
	"github.com/sparkdrop/backend/internal/httpx"
	"github.com/sparkdrop/backend/internal/modules/notifications"
)

type Handler struct{ d *deps.Deps }

func NewHandler(d *deps.Deps) *Handler { return &Handler{d} }

func (h *Handler) RegisterCustomer(g *gin.RouterGroup) {
	g.POST("/after-sales", h.create)
	g.GET("/after-sales", h.listMine)
	g.GET("/after-sales/:id", h.getMine)
	g.GET("/warranties", h.listMyWarranties)
}

func (h *Handler) RegisterAdmin(g *gin.RouterGroup) {
	g.GET("/after-sales", h.adminList)
	g.POST("/after-sales/:id/decision", h.decision)
	g.POST("/after-sales/:id/resolve", h.resolve)
}

type createReq struct {
	OrderItemID string   `json:"order_item_id" binding:"required,uuid"`
	RequestType string   `json:"request_type" binding:"required,oneof=return replacement refund warranty repair"`
	Reason      string   `json:"reason" binding:"required,min=3,max=300"`
	Description string   `json:"description" binding:"max=2000"`
	Attachments []string `json:"attachments"`
}

func (h *Handler) create(c *gin.Context) {
	var req createReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "order_item_id, valid request_type (return/replacement/refund/warranty/repair), and reason are required")
		return
	}
	userID := httpx.UserID(c)
	var requestID string
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		var orderStatus string
		var purchaseDate time.Time
		var returnDays, warrantyDays int
		err := tx.QueryRow(c, `
			SELECT o.order_status::text, o.created_at, p.return_period_days, p.warranty_period_days
			  FROM order_items oi
			  JOIN orders o ON o.id = oi.order_id
			  JOIN products p ON p.id = oi.product_id
			 WHERE oi.id = $1 AND o.customer_id = $2`, req.OrderItemID, userID).
			Scan(&orderStatus, &purchaseDate, &returnDays, &warrantyDays)
		if err != nil {
			return err
		}
		if orderStatus != "delivered" {
			return database.ErrForbidden
		}
		now := time.Now().UTC()
		if (req.RequestType == "return" || req.RequestType == "replacement" || req.RequestType == "refund") &&
			returnDays > 0 && now.After(purchaseDate.AddDate(0, 0, returnDays)) {
			return database.ErrExpired
		}
		if (req.RequestType == "warranty" || req.RequestType == "repair") &&
			warrantyDays > 0 && now.After(purchaseDate.AddDate(0, 0, warrantyDays)) {
			return database.ErrExpired
		}

		if err := tx.QueryRow(c, `
			INSERT INTO after_sales_requests (order_item_id, customer_id, request_type, reason, description, status)
			VALUES ($1, $2, $3, $4, NULLIF($5,''), 'submitted') RETURNING id`,
			req.OrderItemID, userID, req.RequestType, strings.TrimSpace(req.Reason), strings.TrimSpace(req.Description)).
			Scan(&requestID); err != nil {
			return err
		}
		for _, url := range req.Attachments {
			if u := strings.TrimSpace(url); u != "" {
				if _, err := tx.Exec(c, `
					INSERT INTO after_sales_attachments (request_id, file_url, file_type)
					VALUES ($1, $2, 'image')`, requestID, u); err != nil {
					return err
				}
			}
		}
		return notifications.Enqueue(c, tx, userID, notifications.InApp,
			"After-sales request submitted",
			"Your "+req.RequestType+" request has been received and is pending review.")
	})
	if err == database.ErrForbidden {
		httpx.Fail(c, http.StatusConflict, "not_delivered", "after-sales requests are available after delivery")
		return
	}
	if err == database.ErrExpired {
		httpx.Fail(c, http.StatusConflict, "window_expired", "the eligibility period for this item has expired")
		return
	}
	if database.IsNotFound(err) {
		httpx.NotFound(c, "order item")
		return
	}
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.Created(c, gin.H{"id": requestID, "status": "submitted"})
}

func (h *Handler) listMine(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `
		SELECT r.id, r.order_item_id, oi.product_name_snapshot, r.request_type, r.reason, r.status,
		       COALESCE(r.admin_notes,''), r.created_at, r.resolved_at
		  FROM after_sales_requests r
		  JOIN order_items oi ON oi.id = r.order_item_id
		 WHERE r.customer_id = $1
		 ORDER BY r.created_at DESC LIMIT 50`, httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, oiID, pname, rtype, reason, status, notes string
		var createdAt time.Time
		var resolvedAt *time.Time
		if err := rows.Scan(&id, &oiID, &pname, &rtype, &reason, &status, &notes, &createdAt, &resolvedAt); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{
			"id": id, "order_item_id": oiID, "product_name": pname, "request_type": rtype,
			"reason": reason, "status": status, "admin_notes": notes,
			"created_at": createdAt, "resolved_at": resolvedAt,
		})
	}
	httpx.OK(c, out)
}

func (h *Handler) getMine(c *gin.Context) {
	var id, oiID, pname, rtype, reason, desc, status, notes string
	var createdAt time.Time
	var resolvedAt *time.Time
	err := h.d.DB.QueryRow(c, `
		SELECT r.id, r.order_item_id, oi.product_name_snapshot, r.request_type, r.reason,
		       COALESCE(r.description,''), r.status, COALESCE(r.admin_notes,''), r.created_at, r.resolved_at
		  FROM after_sales_requests r
		  JOIN order_items oi ON oi.id = r.order_item_id
		 WHERE r.id = $1 AND r.customer_id = $2`, c.Param("id"), httpx.UserID(c)).
		Scan(&id, &oiID, &pname, &rtype, &reason, &desc, &status, &notes, &createdAt, &resolvedAt)
	if err != nil {
		httpx.NotFound(c, "after-sales request")
		return
	}
	attRows, _ := h.d.DB.Query(c, `SELECT file_url, COALESCE(file_type,'') FROM after_sales_attachments WHERE request_id = $1`, id)
	attachments := []gin.H{}
	if attRows != nil {
		defer attRows.Close()
		for attRows.Next() {
			var u, t string
			if attRows.Scan(&u, &t) == nil {
				attachments = append(attachments, gin.H{"file_url": u, "file_type": t})
			}
		}
	}
	httpx.OK(c, gin.H{
		"id": id, "order_item_id": oiID, "product_name": pname, "request_type": rtype,
		"reason": reason, "description": desc, "status": status, "admin_notes": notes,
		"attachments": attachments, "created_at": createdAt, "resolved_at": resolvedAt,
	})
}

func (h *Handler) listMyWarranties(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `
		SELECT w.id, w.order_item_id, oi.product_name_snapshot, w.warranty_start, w.warranty_end,
		       COALESCE(w.warranty_provider,'SparkDrop'), COALESCE(w.warranty_terms,'')
		  FROM warranties w
		  JOIN order_items oi ON oi.id = w.order_item_id
		  JOIN orders o ON o.id = oi.order_id
		 WHERE o.customer_id = $1
		 ORDER BY w.warranty_end DESC`, httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, oiID, pname, provider, terms string
		var start, end time.Time
		if err := rows.Scan(&id, &oiID, &pname, &start, &end, &provider, &terms); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{
			"id": id, "order_item_id": oiID, "product_name": pname,
			"warranty_start": start, "warranty_end": end,
			"warranty_provider": provider, "warranty_terms": terms,
		})
	}
	httpx.OK(c, out)
}

func (h *Handler) adminList(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `
		SELECT r.id, r.order_item_id, oi.product_name_snapshot, u.full_name, r.request_type,
		       r.reason, r.status, COALESCE(r.admin_notes,''), r.created_at, r.resolved_at
		  FROM after_sales_requests r
		  JOIN order_items oi ON oi.id = r.order_item_id
		  JOIN users u ON u.id = r.customer_id
		 WHERE ($1 = '' OR r.status = $1)
		 ORDER BY r.created_at DESC LIMIT 100`, c.Query("status"))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, oiID, pname, cust, rtype, reason, status, notes string
		var createdAt time.Time
		var resolvedAt *time.Time
		if err := rows.Scan(&id, &oiID, &pname, &cust, &rtype, &reason, &status, &notes, &createdAt, &resolvedAt); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{
			"id": id, "order_item_id": oiID, "product_name": pname, "customer_name": cust,
			"request_type": rtype, "reason": reason, "status": status, "admin_notes": notes,
			"created_at": createdAt, "resolved_at": resolvedAt,
		})
	}
	httpx.OK(c, out)
}

type decisionReq struct {
	Status     string `json:"status" binding:"required,oneof=under_review approved rejected awaiting_collection processing"`
	AdminNotes string `json:"admin_notes" binding:"max=1000"`
}

func (h *Handler) decision(c *gin.Context) {
	var req decisionReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "valid status (under_review/approved/rejected/awaiting_collection/processing) is required")
		return
	}
	var customerID, rtype string
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		if err := tx.QueryRow(c, `
			UPDATE after_sales_requests
			   SET status = $2, admin_notes = NULLIF($3,'')
			 WHERE id = $1
			 RETURNING customer_id, request_type`, c.Param("id"), req.Status, req.AdminNotes).
			Scan(&customerID, &rtype); err != nil {
			return err
		}
		if err := notifications.Enqueue(c, tx, customerID, notifications.InApp,
			"After-sales update",
			"Your "+rtype+" request is now "+strings.ReplaceAll(req.Status, "_", " ")+"."); err != nil {
			return err
		}
		return audit.Log(c, tx, httpx.UserID(c), "after_sales.decision", "after_sales_request", c.Param("id"), gin.H{"status": req.Status})
	})
	if database.IsNotFound(err) {
		httpx.NotFound(c, "after-sales request")
		return
	}
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.OK(c, gin.H{"status": req.Status})
}

type resolveReq struct {
	Status     string `json:"status" binding:"required,oneof=resolved closed"`
	AdminNotes string `json:"admin_notes" binding:"max=1000"`
}

func (h *Handler) resolve(c *gin.Context) {
	var req resolveReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "status must be resolved or closed")
		return
	}
	var customerID, rtype string
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		if err := tx.QueryRow(c, `
			UPDATE after_sales_requests
			   SET status = $2, admin_notes = NULLIF($3,''), resolved_at = now()
			 WHERE id = $1
			 RETURNING customer_id, request_type`, c.Param("id"), req.Status, req.AdminNotes).
			Scan(&customerID, &rtype); err != nil {
			return err
		}
		if err := notifications.Enqueue(c, tx, customerID, notifications.InApp,
			"After-sales "+req.Status,
			"Your "+rtype+" request has been marked "+req.Status+"."); err != nil {
			return err
		}
		return audit.Log(c, tx, httpx.UserID(c), "after_sales.resolve", "after_sales_request", c.Param("id"), gin.H{"status": req.Status})
	})
	if database.IsNotFound(err) {
		httpx.NotFound(c, "after-sales request")
		return
	}
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.OK(c, gin.H{"status": req.Status})
}
