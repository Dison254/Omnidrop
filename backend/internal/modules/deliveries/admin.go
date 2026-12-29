package deliveries

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/sparkdrop/backend/internal/audit"
	"github.com/sparkdrop/backend/internal/database"
	"github.com/sparkdrop/backend/internal/httpx"
	"github.com/sparkdrop/backend/internal/modules/notifications"
)

func (h *Handler) RegisterAdmin(g *gin.RouterGroup) {
	g.GET("/deliveries", h.adminList)
	g.GET("/deliveries/:id/suggestions", h.suggest)
	g.POST("/deliveries/:id/assign", h.assign)
	g.GET("/riders", h.listRiders)
	g.POST("/riders/:id/approval", h.approveRider)
	g.PUT("/riders/:id", h.updateRider)
	g.GET("/delivery-zones", h.listZones)
	g.POST("/delivery-zones", h.createZone)
	g.PUT("/delivery-zones/:id", h.updateZone)
}

func (h *Handler) adminList(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `
		SELECT d.id, d.delivery_status::text, o.order_number, o.order_status::text, a.town, COALESCE(a.estate,''), COALESCE(u.full_name,''), d.created_at
		  FROM deliveries d JOIN orders o ON o.id = d.order_id JOIN addresses a ON a.id = o.address_id
		  LEFT JOIN riders r ON r.id = d.rider_id LEFT JOIN users u ON u.id = r.user_id
		 WHERE ($1 = '' OR d.delivery_status::text = $1) ORDER BY d.created_at DESC LIMIT 100`, c.Query("status"))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, ds, num, os, town, estate, rider string
		var at time.Time
		if err := rows.Scan(&id, &ds, &num, &os, &town, &estate, &rider, &at); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{"id": id, "delivery_status": ds, "order_number": num, "order_status": os, "town": town, "estate": estate, "rider": rider, "created_at": at})
	}
	httpx.OK(c, out)
}

// suggest ranks eligible riders: approved and available, in the delivery's town/zone, fewest open deliveries first.
// This is the "system recommends" half of the hybrid assignment; the admin always has the last word.
func (h *Handler) suggest(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `
		SELECT r.id, u.full_name, r.vehicle_type,
		       (SELECT COUNT(*) FROM deliveries x WHERE x.rider_id = r.id AND x.delivery_status IN ('assigned','accepted','out_for_delivery')) AS open_jobs,
		       (z.id IS NOT NULL AND z.town ILIKE a.town) AS in_zone
		  FROM deliveries d
		  JOIN orders o ON o.id = d.order_id JOIN addresses a ON a.id = o.address_id
		  JOIN riders r ON r.approval_status = 'approved' AND r.availability_status = 'available'
		  JOIN users u ON u.id = r.user_id AND u.status = 'active'
		  LEFT JOIN delivery_zones z ON z.id = r.zone_id
		 WHERE d.id = $1
		 ORDER BY in_zone DESC, open_jobs ASC, u.full_name LIMIT 10`, c.Param("id"))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, name string
		var vehicle *string
		var open int
		var inZone bool
		if err := rows.Scan(&id, &name, &vehicle, &open, &inZone); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{"rider_id": id, "name": name, "vehicle_type": vehicle, "open_deliveries": open, "in_zone": inZone})
	}
	httpx.OK(c, out)
}

// assign (and reassign) offers the delivery to a rider. Only unstarted deliveries can be moved.
func (h *Handler) assign(c *gin.Context) {
	var req struct {
		RiderID string `json:"rider_id" binding:"required,uuid"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "rider_id is required")
		return
	}
	adminID := httpx.UserID(c)
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		var orderID, status, orderStatus, riderUser string
		if err := tx.QueryRow(c, `SELECT d.order_id, d.delivery_status::text, o.order_status::text FROM deliveries d JOIN orders o ON o.id = d.order_id
			WHERE d.id = $1 FOR UPDATE OF d`, c.Param("id")).Scan(&orderID, &status, &orderStatus); err != nil {
			return biz(http.StatusNotFound, "not_found", "delivery not found")
		}
		if status == "out_for_delivery" || status == "delivered" || status == "cancelled" {
			return biz(http.StatusConflict, "locked", "this delivery can no longer be reassigned")
		}
		if err := tx.QueryRow(c, `SELECT user_id FROM riders WHERE id = $1 AND approval_status = 'approved'`, req.RiderID).Scan(&riderUser); err != nil {
			return biz(http.StatusBadRequest, "bad_rider", "that rider is not approved")
		}
		if _, err := tx.Exec(c, `UPDATE rider_assignments SET assignment_status = 'cancelled' WHERE delivery_id = $1 AND assignment_status IN ('offered','accepted')`, c.Param("id")); err != nil {
			return err
		}
		if _, err := tx.Exec(c, `INSERT INTO rider_assignments (delivery_id, rider_id, assigned_by) VALUES ($1,$2,$3)`, c.Param("id"), req.RiderID, adminID); err != nil {
			return err
		}
		if _, err := tx.Exec(c, `UPDATE deliveries SET rider_id = $2, delivery_status = 'assigned' WHERE id = $1`, c.Param("id"), req.RiderID); err != nil {
			return err
		}
		if orderStatus == "ready_for_dispatch" {
			if _, err := tx.Exec(c, `UPDATE orders SET order_status = 'rider_assigned', updated_at = now() WHERE id = $1`, orderID); err != nil {
				return err
			}
			if _, err := tx.Exec(c, `INSERT INTO order_status_history (order_id, previous_status, new_status, changed_by) VALUES ($1,'ready_for_dispatch','rider_assigned',$2)`, orderID, adminID); err != nil {
				return err
			}
		}
		if err := notifications.Enqueue(c, tx, riderUser, notifications.InApp, "New delivery", "You have a new delivery assignment. Open the app to accept it."); err != nil {
			return err
		}
		return audit.Log(c, tx, adminID, "delivery.assign", "delivery", c.Param("id"), gin.H{"rider_id": req.RiderID})
	})
	if err != nil {
		h.fail(c, err)
		return
	}
	httpx.OK(c, gin.H{"assigned": true})
}

func (h *Handler) listRiders(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `
		SELECT r.id, u.full_name, u.phone, r.approval_status::text, r.availability_status::text, COALESCE(r.vehicle_type,''), r.commission_per_delivery,
		       (SELECT COUNT(*) FROM deliveries d WHERE d.rider_id = r.id AND d.delivery_status = 'delivered'),
		       (SELECT COUNT(*) FROM rider_documents rd WHERE rd.rider_id = r.id)
		  FROM riders r JOIN users u ON u.id = r.user_id
		 WHERE ($1 = '' OR r.approval_status::text = $1) ORDER BY r.created_at DESC LIMIT 200`, c.Query("approval_status"))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, name, ph, approval, avail, vehicle string
		var commission, delivered, docs int64
		if err := rows.Scan(&id, &name, &ph, &approval, &avail, &vehicle, &commission, &delivered, &docs); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{"id": id, "name": name, "phone": ph, "approval_status": approval, "availability_status": avail,
			"vehicle_type": vehicle, "commission_per_delivery": commission, "deliveries_completed": delivered, "documents": docs})
	}
	httpx.OK(c, out)
}

func (h *Handler) approveRider(c *gin.Context) {
	var req struct {
		Decision string `json:"decision" binding:"required,oneof=approved rejected"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "decision must be approved or rejected")
		return
	}
	tag, err := h.d.DB.Exec(c, `UPDATE riders SET approval_status = $2::approval_status,
		availability_status = CASE WHEN $2 = 'approved' THEN availability_status ELSE 'offline' END WHERE id = $1`, c.Param("id"), req.Decision)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.NotFound(c, "rider")
		return
	}
	_ = audit.Log(c, h.d.DB, httpx.UserID(c), "rider."+req.Decision, "rider", c.Param("id"), nil)
	httpx.OK(c, gin.H{"approval_status": req.Decision})
}

func (h *Handler) updateRider(c *gin.Context) {
	var req struct {
		ZoneID     *string `json:"zone_id" binding:"omitempty,uuid"`
		Commission *int64  `json:"commission_per_delivery" binding:"omitempty,min=0"`
		Active     *bool   `json:"active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "invalid rider update")
		return
	}
	err := database.InTx(c, h.d.DB, func(tx pgx.Tx) error {
		if _, err := tx.Exec(c, `UPDATE riders SET zone_id = COALESCE($2::uuid, zone_id), commission_per_delivery = COALESCE($3, commission_per_delivery) WHERE id = $1`,
			c.Param("id"), req.ZoneID, req.Commission); err != nil {
			return err
		}
		if req.Active != nil {
			status := "inactive"
			if *req.Active {
				status = "active"
			}
			if _, err := tx.Exec(c, `UPDATE users SET status = $2::user_status WHERE id = (SELECT user_id FROM riders WHERE id = $1)`, c.Param("id"), status); err != nil {
				return err
			}
			if !*req.Active {
				if _, err := tx.Exec(c, `UPDATE riders SET availability_status = 'offline' WHERE id = $1`, c.Param("id")); err != nil {
					return err
				}
			}
		}
		return audit.Log(c, tx, httpx.UserID(c), "rider.update", "rider", c.Param("id"), req)
	})
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.OK(c, gin.H{"updated": true})
}

func (h *Handler) listZones(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `SELECT id, town, area_name, is_free_delivery, delivery_fee, is_active FROM delivery_zones ORDER BY town, area_name`)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, town, area string
		var free, active bool
		var fee int64
		if err := rows.Scan(&id, &town, &area, &free, &fee, &active); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{"id": id, "town": town, "area_name": area, "is_free_delivery": free, "delivery_fee": fee, "is_active": active})
	}
	httpx.OK(c, out)
}

type zoneReq struct {
	Town string `json:"town" binding:"required,min=2,max=60"`
	Area string `json:"area_name" binding:"max=80"`
	Free bool   `json:"is_free_delivery"`
	Fee  int64  `json:"delivery_fee" binding:"min=0"` // minor units
}

func (h *Handler) createZone(c *gin.Context) {
	var req zoneReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "town is required and fee cannot be negative")
		return
	}
	var id string
	if err := h.d.DB.QueryRow(c, `INSERT INTO delivery_zones (town, area_name, is_free_delivery, delivery_fee) VALUES ($1,$2,$3,$4) RETURNING id`,
		req.Town, req.Area, req.Free, req.Fee).Scan(&id); err != nil {
		if database.IsUniqueViolation(err, "") {
			httpx.Conflict(c, "duplicate", "that town/area already exists")
			return
		}
		httpx.Internal(c, h.d.Log, err)
		return
	}
	_ = audit.Log(c, h.d.DB, httpx.UserID(c), "zone.create", "zone", id, req)
	httpx.Created(c, gin.H{"id": id})
}

func (h *Handler) updateZone(c *gin.Context) {
	var req struct {
		Free   *bool  `json:"is_free_delivery"`
		Fee    *int64 `json:"delivery_fee" binding:"omitempty,min=0"`
		Active *bool  `json:"is_active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "invalid zone update")
		return
	}
	tag, err := h.d.DB.Exec(c, `UPDATE delivery_zones SET is_free_delivery = COALESCE($2,is_free_delivery), delivery_fee = COALESCE($3,delivery_fee), is_active = COALESCE($4,is_active) WHERE id = $1`,
		c.Param("id"), req.Free, req.Fee, req.Active)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.NotFound(c, "zone")
		return
	}
	_ = audit.Log(c, h.d.DB, httpx.UserID(c), "zone.update", "zone", c.Param("id"), req)
	httpx.OK(c, gin.H{"updated": true})
}
