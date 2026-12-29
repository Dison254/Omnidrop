// Package users covers the customer's own profile and saved delivery addresses.
package users

import (
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/sparkdrop/backend/internal/core/phone"
	"github.com/sparkdrop/backend/internal/database"
	"github.com/sparkdrop/backend/internal/deps"
	"github.com/sparkdrop/backend/internal/httpx"
)

type Handler struct{ d *deps.Deps }

func NewHandler(d *deps.Deps) *Handler { return &Handler{d} }

func (h *Handler) Register(g *gin.RouterGroup) {
	g.GET("/addresses", h.listAddresses)
	g.POST("/addresses", h.createAddress)
	g.PUT("/addresses/:id", h.updateAddress)
	g.DELETE("/addresses/:id", h.deleteAddress)
	g.PUT("/me", h.updateProfile)
}

func (h *Handler) updateProfile(c *gin.Context) {
	var req struct {
		FullName string `json:"full_name" binding:"required,min=2,max=120"`
		Email    string `json:"email" binding:"omitempty,email,max=160"`
		Phone    string `json:"phone" binding:"omitempty"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "name is required; email must be valid")
		return
	}
	var ph string
	if strings.TrimSpace(req.Phone) != "" {
		norm, err := phone.Normalize(req.Phone)
		if err != nil {
			httpx.BadRequest(c, "enter a valid Kenyan mobile number")
			return
		}
		ph = norm
	}
	_, err := h.d.DB.Exec(c,
		`UPDATE users
		    SET full_name = $2,
		        email = COALESCE(NULLIF(lower($3),''), email),
		        phone = COALESCE(NULLIF($4,''), phone),
		        updated_at = now()
		  WHERE id = $1`,
		httpx.UserID(c), strings.TrimSpace(req.FullName), strings.TrimSpace(req.Email), ph)
	if err != nil {
		if database.IsUniqueViolation(err, "") {
			httpx.Conflict(c, "duplicate", "that email is already in use")
			return
		}
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.OK(c, gin.H{"updated": true})
}

func (h *Handler) listAddresses(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `SELECT id, address_label, county, town, estate, street, building, landmark, latitude, longitude, is_default
		FROM addresses WHERE user_id = $1 AND deleted_at IS NULL ORDER BY is_default DESC, created_at`, httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, label, county, town string
		var estate, street, building, landmark *string
		var lat, lng *float64
		var def bool
		if err := rows.Scan(&id, &label, &county, &town, &estate, &street, &building, &landmark, &lat, &lng, &def); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{"id": id, "label": label, "county": county, "town": town, "estate": estate, "street": street,
			"building": building, "landmark": landmark, "latitude": lat, "longitude": lng, "is_default": def})
	}
	httpx.OK(c, out)
}

type addrReq struct {
	Label     string   `json:"label" binding:"max=40"`
	County    string   `json:"county" binding:"max=60"`
	Town      string   `json:"town" binding:"required,min=2,max=60"`
	Estate    string   `json:"estate" binding:"max=80"`
	Street    string   `json:"street" binding:"max=120"`
	Building  string   `json:"building" binding:"max=80"`
	Landmark  string   `json:"landmark" binding:"max=160"`
	Latitude  *float64 `json:"latitude" binding:"omitempty,min=-90,max=90"`
	Longitude *float64 `json:"longitude" binding:"omitempty,min=-180,max=180"`
	IsDefault bool     `json:"is_default"`
}

func (h *Handler) createAddress(c *gin.Context) {
	var req addrReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "town is required; check the other fields")
		return
	}
	if req.Label == "" {
		req.Label = "Home"
	}
	if req.County == "" {
		req.County = "Tharaka Nithi"
	}
	var id string
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		var n int
		if err := tx.QueryRow(c, `SELECT COUNT(*) FROM addresses WHERE user_id = $1 AND deleted_at IS NULL`, httpx.UserID(c)).Scan(&n); err != nil {
			return err
		}
		if n == 0 {
			req.IsDefault = true
		}
		if req.IsDefault {
			if _, err := tx.Exec(c, `UPDATE addresses SET is_default = false WHERE user_id = $1`, httpx.UserID(c)); err != nil {
				return err
			}
		}
		return tx.QueryRow(c, `INSERT INTO addresses (user_id, address_label, county, town, estate, street, building, landmark, latitude, longitude, is_default)
			VALUES ($1,$2,$3,$4,NULLIF($5,''),NULLIF($6,''),NULLIF($7,''),NULLIF($8,''),$9,$10,$11) RETURNING id`,
			httpx.UserID(c), req.Label, req.County, req.Town, req.Estate, req.Street, req.Building, req.Landmark, req.Latitude, req.Longitude, req.IsDefault).Scan(&id)
	})
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.Created(c, gin.H{"id": id})
}

func (h *Handler) updateAddress(c *gin.Context) {
	var req addrReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "town is required; check the other fields")
		return
	}
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		if req.IsDefault {
			if _, err := tx.Exec(c, `UPDATE addresses SET is_default = false WHERE user_id = $1`, httpx.UserID(c)); err != nil {
				return err
			}
		}
		tag, err := tx.Exec(c, `UPDATE addresses SET address_label = COALESCE(NULLIF($3,''), address_label), county = COALESCE(NULLIF($4,''), county), town = $5,
			estate = NULLIF($6,''), street = NULLIF($7,''), building = NULLIF($8,''), landmark = NULLIF($9,''), latitude = $10, longitude = $11,
			is_default = $12 WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
			c.Param("id"), httpx.UserID(c), req.Label, req.County, req.Town, req.Estate, req.Street, req.Building, req.Landmark, req.Latitude, req.Longitude, req.IsDefault)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return nil
	})
	if database.IsNotFound(err) {
		httpx.NotFound(c, "address")
		return
	}
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.OK(c, gin.H{"updated": true})
}

// deleteAddress soft-deletes: past orders keep pointing at the row.
func (h *Handler) deleteAddress(c *gin.Context) {
	tag, err := h.d.DB.Exec(c, `UPDATE addresses SET deleted_at = now(), is_default = false WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`, c.Param("id"), httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.NotFound(c, "address")
		return
	}
	httpx.OK(c, gin.H{"deleted": true})
}
