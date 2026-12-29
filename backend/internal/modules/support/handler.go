// Package support implements PRD Module 14: in-app customer support chat accessible to admins.
package support

import (
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/sparkdrop/backend/internal/deps"
	"github.com/sparkdrop/backend/internal/httpx"
)

type Handler struct{ d *deps.Deps }

func NewHandler(d *deps.Deps) *Handler { return &Handler{d} }

func (h *Handler) RegisterCustomer(g *gin.RouterGroup) {
	g.POST("/support/conversations", h.createConversation)
	g.GET("/support/conversations", h.listMyConversations)
}

// RegisterAuthed mounts shared message routes; ownership or admin role is checked in SQL.
func (h *Handler) RegisterAuthed(g *gin.RouterGroup) {
	g.GET("/support/conversations/:id/messages", h.listMessages)
	g.POST("/support/conversations/:id/messages", h.postMessage)
}

func (h *Handler) RegisterAdmin(g *gin.RouterGroup) {
	g.GET("/support/conversations", h.adminList)
	g.POST("/support/conversations/:id/assign", h.assign)
	g.POST("/support/conversations/:id/status", h.updateStatus)
}

func (h *Handler) createConversation(c *gin.Context) {
	var id string
	err := h.d.DB.QueryRow(c, `
		INSERT INTO support_conversations (customer_id, status)
		VALUES ($1, 'open') RETURNING id`, httpx.UserID(c)).Scan(&id)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.Created(c, gin.H{"id": id, "status": "open"})
}

func (h *Handler) listMyConversations(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `
		SELECT id, status, assigned_admin_id, created_at
		  FROM support_conversations
		 WHERE customer_id = $1
		 ORDER BY created_at DESC LIMIT 50`, httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, status string
		var adminID *string
		var at time.Time
		if err := rows.Scan(&id, &status, &adminID, &at); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{"id": id, "status": status, "assigned_admin_id": adminID, "created_at": at})
	}
	httpx.OK(c, out)
}

func (h *Handler) canAccess(c *gin.Context, convID string) bool {
	if httpx.Role(c) == "admin" {
		var exists bool
		_ = h.d.DB.QueryRow(c, `SELECT EXISTS(SELECT 1 FROM support_conversations WHERE id = $1)`, convID).Scan(&exists)
		return exists
	}
	var exists bool
	_ = h.d.DB.QueryRow(c, `SELECT EXISTS(SELECT 1 FROM support_conversations WHERE id = $1 AND customer_id = $2)`,
		convID, httpx.UserID(c)).Scan(&exists)
	return exists
}

func (h *Handler) listMessages(c *gin.Context) {
	convID := c.Param("id")
	if !h.canAccess(c, convID) {
		httpx.NotFound(c, "conversation")
		return
	}
	rows, err := h.d.DB.Query(c, `
		SELECT m.id, m.sender_id, u.full_name, u.role::text, m.message, m.created_at
		  FROM support_messages m
		  JOIN users u ON u.id = m.sender_id
		 WHERE m.conversation_id = $1
		 ORDER BY m.created_at ASC LIMIT 200`, convID)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, senderID, name, role, msg string
		var at time.Time
		if err := rows.Scan(&id, &senderID, &name, &role, &msg, &at); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{
			"id": id, "sender_id": senderID, "sender_name": name,
			"sender_role": role, "message": msg, "created_at": at,
		})
	}
	httpx.OK(c, out)
}

type msgReq struct {
	Message string `json:"message" binding:"required,min=1,max=2000"`
}

func (h *Handler) postMessage(c *gin.Context) {
	convID := c.Param("id")
	if !h.canAccess(c, convID) {
		httpx.NotFound(c, "conversation")
		return
	}
	var req msgReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "message is required")
		return
	}
	var id string
	err := h.d.DB.QueryRow(c, `
		INSERT INTO support_messages (conversation_id, sender_id, message)
		VALUES ($1, $2, $3) RETURNING id`, convID, httpx.UserID(c), strings.TrimSpace(req.Message)).Scan(&id)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.Created(c, gin.H{"id": id, "conversation_id": convID})
}

func (h *Handler) adminList(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `
		SELECT c.id, u.full_name, COALESCE(u.phone,''), c.status, c.assigned_admin_id, c.created_at
		  FROM support_conversations c
		  JOIN users u ON u.id = c.customer_id
		 WHERE ($1 = '' OR c.status = $1)
		 ORDER BY c.created_at DESC LIMIT 100`, c.Query("status"))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, name, phone, status string
		var adminID *string
		var at time.Time
		if err := rows.Scan(&id, &name, &phone, &status, &adminID, &at); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{
			"id": id, "customer_name": name, "customer_phone": phone,
			"status": status, "assigned_admin_id": adminID, "created_at": at,
		})
	}
	httpx.OK(c, out)
}

func (h *Handler) assign(c *gin.Context) {
	tag, err := h.d.DB.Exec(c, `
		UPDATE support_conversations SET assigned_admin_id = $2 WHERE id = $1`,
		c.Param("id"), httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.NotFound(c, "conversation")
		return
	}
	httpx.OK(c, gin.H{"assigned_admin_id": httpx.UserID(c)})
}

type statusReq struct {
	Status string `json:"status" binding:"required,oneof=open closed"`
}

func (h *Handler) updateStatus(c *gin.Context) {
	var req statusReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "status must be open or closed")
		return
	}
	tag, err := h.d.DB.Exec(c, `UPDATE support_conversations SET status = $2 WHERE id = $1`,
		c.Param("id"), req.Status)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.NotFound(c, "conversation")
		return
	}
	httpx.OK(c, gin.H{"status": req.Status})
}
