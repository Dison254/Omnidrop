// Package reviews implements PRD Module 12: verified-purchase product ratings, reviews, and moderation.
package reviews

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/sparkdrop/backend/internal/audit"
	"github.com/sparkdrop/backend/internal/database"
	"github.com/sparkdrop/backend/internal/deps"
	"github.com/sparkdrop/backend/internal/httpx"
)

type Handler struct{ d *deps.Deps }

func NewHandler(d *deps.Deps) *Handler { return &Handler{d} }

func (h *Handler) RegisterPublic(g *gin.RouterGroup) {
	g.GET("/products/:id/reviews", h.listForProduct)
}

func (h *Handler) RegisterCustomer(g *gin.RouterGroup) {
	g.POST("/reviews", h.create)
	g.PUT("/reviews/:id", h.update)
	g.DELETE("/reviews/:id", h.remove)
}

func (h *Handler) RegisterAdmin(g *gin.RouterGroup) {
	g.GET("/reviews", h.adminList)
	g.POST("/reviews/:id/moderate", h.moderate)
}

func (h *Handler) listForProduct(c *gin.Context) {
	productID := c.Param("id")
	var avg float64
	var total int64
	var s1, s2, s3, s4, s5 int64
	if err := h.d.DB.QueryRow(c, `
		SELECT COALESCE(AVG(rating)::float8, 0), COUNT(*),
		       COUNT(*) FILTER (WHERE rating = 1),
		       COUNT(*) FILTER (WHERE rating = 2),
		       COUNT(*) FILTER (WHERE rating = 3),
		       COUNT(*) FILTER (WHERE rating = 4),
		       COUNT(*) FILTER (WHERE rating = 5)
		  FROM product_reviews
		 WHERE product_id = $1 AND status = 'visible'`, productID).
		Scan(&avg, &total, &s1, &s2, &s3, &s4, &s5); err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}

	rows, err := h.d.DB.Query(c, `
		SELECT r.id, r.rating, COALESCE(r.comment,''), r.created_at, u.full_name
		  FROM product_reviews r
		  JOIN users u ON u.id = r.user_id
		 WHERE r.product_id = $1 AND r.status = 'visible'
		 ORDER BY r.created_at DESC LIMIT 100`, productID)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()

	items := []gin.H{}
	for rows.Next() {
		var id, comment, author string
		var rating int
		var at time.Time
		if err := rows.Scan(&id, &rating, &comment, &at, &author); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		items = append(items, gin.H{
			"id": id, "rating": rating, "comment": comment,
			"author": author, "created_at": at,
		})
	}
	httpx.OK(c, gin.H{
		"average_rating": avg,
		"total_reviews":  total,
		"distribution":   gin.H{"1": s1, "2": s2, "3": s3, "4": s4, "5": s5},
		"items":          items,
	})
}

type createReq struct {
	OrderItemID string `json:"order_item_id" binding:"required,uuid"`
	Rating      int    `json:"rating" binding:"required,min=1,max=5"`
	Comment     string `json:"comment" binding:"max=2000"`
}

func (h *Handler) create(c *gin.Context) {
	var req createReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "order_item_id and rating (1-5) are required")
		return
	}
	userID := httpx.UserID(c)
	var productID, orderStatus string
	err := h.d.DB.QueryRow(c, `
		SELECT oi.product_id, o.order_status::text
		  FROM order_items oi
		  JOIN orders o ON o.id = oi.order_id
		 WHERE oi.id = $1 AND o.customer_id = $2`, req.OrderItemID, userID).
		Scan(&productID, &orderStatus)
	if err != nil {
		httpx.NotFound(c, "purchased item")
		return
	}
	if orderStatus != "delivered" {
		httpx.Fail(c, http.StatusConflict, "not_delivered", "you can review a product after delivery")
		return
	}
	var id string
	err = h.d.DB.QueryRow(c, `
		INSERT INTO product_reviews (product_id, user_id, order_item_id, rating, comment)
		VALUES ($1, $2, $3, $4, NULLIF($5,'')) RETURNING id`,
		productID, userID, req.OrderItemID, req.Rating, req.Comment).Scan(&id)
	if err != nil {
		if database.IsUniqueViolation(err, "") {
			httpx.Conflict(c, "already_reviewed", "you have already reviewed this purchase")
			return
		}
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.Created(c, gin.H{"id": id, "product_id": productID, "rating": req.Rating})
}

type updateReq struct {
	Rating  int    `json:"rating" binding:"required,min=1,max=5"`
	Comment string `json:"comment" binding:"max=2000"`
}

func (h *Handler) update(c *gin.Context) {
	var req updateReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "rating must be between 1 and 5")
		return
	}
	tag, err := h.d.DB.Exec(c, `
		UPDATE product_reviews SET rating = $3, comment = NULLIF($4,'')
		 WHERE id = $1 AND user_id = $2`, c.Param("id"), httpx.UserID(c), req.Rating, req.Comment)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.NotFound(c, "review")
		return
	}
	httpx.OK(c, gin.H{"updated": true})
}

func (h *Handler) remove(c *gin.Context) {
	tag, err := h.d.DB.Exec(c, `DELETE FROM product_reviews WHERE id = $1 AND user_id = $2`,
		c.Param("id"), httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.NotFound(c, "review")
		return
	}
	httpx.OK(c, gin.H{"deleted": true})
}

func (h *Handler) adminList(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `
		SELECT r.id, r.product_id, p.name, u.full_name, r.rating, COALESCE(r.comment,''), r.status, r.created_at
		  FROM product_reviews r
		  JOIN products p ON p.id = r.product_id
		  JOIN users u ON u.id = r.user_id
		 WHERE ($1 = '' OR r.status = $1)
		 ORDER BY r.created_at DESC LIMIT 100`, c.Query("status"))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, pid, pname, author, comment, status string
		var rating int
		var at time.Time
		if err := rows.Scan(&id, &pid, &pname, &author, &rating, &comment, &status, &at); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{
			"id": id, "product_id": pid, "product_name": pname, "author": author,
			"rating": rating, "comment": comment, "status": status, "created_at": at,
		})
	}
	httpx.OK(c, out)
}

type moderateReq struct {
	Status string `json:"status" binding:"required,oneof=visible hidden"`
}

func (h *Handler) moderate(c *gin.Context) {
	var req moderateReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "status must be visible or hidden")
		return
	}
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		tag, err := tx.Exec(c, `UPDATE product_reviews SET status = $2 WHERE id = $1`, c.Param("id"), req.Status)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return audit.Log(c, tx, httpx.UserID(c), "review.moderate", "product_review", c.Param("id"), gin.H{"status": req.Status})
	})
	if database.IsNotFound(err) {
		httpx.NotFound(c, "review")
		return
	}
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.OK(c, gin.H{"status": req.Status})
}
