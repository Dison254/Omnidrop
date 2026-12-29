// Package coupons implements PRD Module 13: promotions, discount codes, and admin CRUD.
package coupons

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
)

type Handler struct{ d *deps.Deps }

func NewHandler(d *deps.Deps) *Handler { return &Handler{d} }

func (h *Handler) RegisterCustomer(g *gin.RouterGroup) {
	g.GET("/coupons/validate", h.validate)
}

func (h *Handler) RegisterAdmin(g *gin.RouterGroup) {
	g.GET("/coupons", h.adminList)
	g.POST("/coupons", h.create)
	g.PUT("/coupons/:id", h.update)
	g.DELETE("/coupons/:id", h.deactivate)
}

func (h *Handler) validate(c *gin.Context) {
	code := strings.ToUpper(strings.TrimSpace(c.Query("code")))
	if code == "" {
		httpx.BadRequest(c, "code query parameter is required")
		return
	}
	var id, dtype string
	var dval, minAmt int64
	var maxDisc *int64
	var limit *int
	var starts, expires *time.Time
	var active bool
	err := h.d.DB.QueryRow(c, `
		SELECT id, discount_type, discount_value, minimum_order_amount, maximum_discount, usage_limit, starts_at, expires_at, is_active
		  FROM coupons WHERE upper(code) = $1`, code).
		Scan(&id, &dtype, &dval, &minAmt, &maxDisc, &limit, &starts, &expires, &active)
	if err != nil {
		httpx.NotFound(c, "coupon")
		return
	}
	now := time.Now().UTC()
	if !active || (starts != nil && now.Before(*starts)) || (expires != nil && now.After(*expires)) {
		httpx.Fail(c, http.StatusConflict, "coupon_inactive", "this coupon is expired or inactive")
		return
	}
	if limit != nil {
		var used int
		_ = h.d.DB.QueryRow(c, `SELECT COUNT(*) FROM coupon_redemptions WHERE coupon_id = $1`, id).Scan(&used)
		if used >= *limit {
			httpx.Fail(c, http.StatusConflict, "coupon_exhausted", "this coupon has reached its usage limit")
			return
		}
	}
	httpx.OK(c, gin.H{
		"id": id, "code": code, "discount_type": dtype, "discount_value": dval,
		"minimum_order_amount": minAmt, "maximum_discount": maxDisc,
		"expires_at": expires, "valid": true,
	})
}

func (h *Handler) adminList(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `
		SELECT id, code, discount_type, discount_value, minimum_order_amount, maximum_discount,
		       usage_limit, starts_at, expires_at, is_active,
		       (SELECT COUNT(*) FROM coupon_redemptions r WHERE r.coupon_id = coupons.id) AS redemptions
		  FROM coupons ORDER BY code`)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, code, dtype string
		var dval, minAmt, redemptions int64
		var maxDisc *int64
		var limit *int
		var starts, expires *time.Time
		var active bool
		if err := rows.Scan(&id, &code, &dtype, &dval, &minAmt, &maxDisc, &limit, &starts, &expires, &active, &redemptions); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{
			"id": id, "code": code, "discount_type": dtype, "discount_value": dval,
			"minimum_order_amount": minAmt, "maximum_discount": maxDisc,
			"usage_limit": limit, "starts_at": starts, "expires_at": expires,
			"is_active": active, "redemptions": redemptions,
		})
	}
	httpx.OK(c, out)
}

type couponReq struct {
	Code               string     `json:"code" binding:"required,min=2,max=40"`
	DiscountType       string     `json:"discount_type" binding:"required,oneof=percent fixed"`
	DiscountValue      int64      `json:"discount_value" binding:"required,gt=0"`
	MinimumOrderAmount int64      `json:"minimum_order_amount" binding:"min=0"`
	MaximumDiscount    *int64     `json:"maximum_discount"`
	UsageLimit         *int       `json:"usage_limit"`
	StartsAt           *time.Time `json:"starts_at"`
	ExpiresAt          *time.Time `json:"expires_at"`
	IsActive           *bool      `json:"is_active"`
}

func (h *Handler) create(c *gin.Context) {
	var req couponReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "code, discount_type (percent/fixed), and positive discount_value are required")
		return
	}
	if req.DiscountType == "percent" && req.DiscountValue > 100 {
		httpx.BadRequest(c, "percent discount cannot exceed 100")
		return
	}
	active := true
	if req.IsActive != nil {
		active = *req.IsActive
	}
	code := strings.ToUpper(strings.TrimSpace(req.Code))
	var id string
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		if err := tx.QueryRow(c, `
			INSERT INTO coupons (code, discount_type, discount_value, minimum_order_amount, maximum_discount, usage_limit, starts_at, expires_at, is_active)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
			code, req.DiscountType, req.DiscountValue, req.MinimumOrderAmount, req.MaximumDiscount, req.UsageLimit, req.StartsAt, req.ExpiresAt, active).
			Scan(&id); err != nil {
			return err
		}
		return audit.Log(c, tx, httpx.UserID(c), "coupon.create", "coupon", id, gin.H{"code": code})
	})
	if database.IsUniqueViolation(err, "") {
		httpx.Conflict(c, "duplicate_code", "a coupon with this code already exists")
		return
	}
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.Created(c, gin.H{"id": id, "code": code})
}

func (h *Handler) update(c *gin.Context) {
	var req couponReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "check coupon fields")
		return
	}
	if req.DiscountType == "percent" && req.DiscountValue > 100 {
		httpx.BadRequest(c, "percent discount cannot exceed 100")
		return
	}
	active := true
	if req.IsActive != nil {
		active = *req.IsActive
	}
	code := strings.ToUpper(strings.TrimSpace(req.Code))
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		tag, err := tx.Exec(c, `
			UPDATE coupons
			   SET code = $2, discount_type = $3, discount_value = $4, minimum_order_amount = $5,
			       maximum_discount = $6, usage_limit = $7, starts_at = $8, expires_at = $9, is_active = $10
			 WHERE id = $1`,
			c.Param("id"), code, req.DiscountType, req.DiscountValue, req.MinimumOrderAmount,
			req.MaximumDiscount, req.UsageLimit, req.StartsAt, req.ExpiresAt, active)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return audit.Log(c, tx, httpx.UserID(c), "coupon.update", "coupon", c.Param("id"), gin.H{"code": code, "is_active": active})
	})
	if database.IsNotFound(err) {
		httpx.NotFound(c, "coupon")
		return
	}
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.OK(c, gin.H{"updated": true})
}

func (h *Handler) deactivate(c *gin.Context) {
	tag, err := h.d.DB.Exec(c, `UPDATE coupons SET is_active = false WHERE id = $1`, c.Param("id"))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.NotFound(c, "coupon")
		return
	}
	httpx.OK(c, gin.H{"is_active": false})
}
