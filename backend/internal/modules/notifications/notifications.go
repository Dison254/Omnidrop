// Package notifications queues messages in the database (transactionally with the event that caused them)
// and a background worker delivers them. Queueing inside the order transaction means a rolled-back
// order never sends a message.
package notifications

import (
	"context"
	"log/slog"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/sparkdrop/backend/internal/database"
	"github.com/sparkdrop/backend/internal/deps"
	"github.com/sparkdrop/backend/internal/httpx"
	"github.com/sparkdrop/backend/internal/integrations/sms"
)

const (
	InApp = "in_app"
	Push  = "push"
	SMS   = "sms"
)

func Enqueue(ctx context.Context, q database.Querier, userID, channel, title, message string) error {
	_, err := q.Exec(ctx,
		`INSERT INTO notifications (user_id, title, message, channel) VALUES ($1,$2,$3,$4)`,
		userID, title, message, channel)
	return err
}

// Worker delivers queued notifications. in_app items are already visible via the API, so they are
// just marked sent; sms goes through Africa's Talking; push is skipped until FCM is wired up.
func RunWorker(ctx context.Context, d *deps.Deps, client *sms.Client) {
	t := time.NewTicker(5 * time.Second)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			if err := deliverBatch(ctx, d, client); err != nil {
				d.Log.Error("notification worker", "err", err)
			}
		}
	}
}

func deliverBatch(ctx context.Context, d *deps.Deps, client *sms.Client) error {
	rows, err := d.DB.Query(ctx,
		`SELECT n.id, n.channel, n.message, u.phone
		   FROM notifications n JOIN users u ON u.id = n.user_id
		  WHERE n.status = 'queued' AND n.attempts < 5
		  ORDER BY n.created_at LIMIT 50`)
	if err != nil {
		return err
	}
	type job struct{ id, channel, message, phone string }
	var jobs []job
	for rows.Next() {
		var j job
		if err := rows.Scan(&j.id, &j.channel, &j.message, &j.phone); err != nil {
			rows.Close()
			return err
		}
		jobs = append(jobs, j)
	}
	rows.Close()

	for _, j := range jobs {
		status := "sent"
		switch j.channel {
		case SMS:
			if err := client.Send(ctx, j.phone, j.message); err != nil {
				slog.Warn("sms send failed", "id", j.id, "err", err)
				if _, e := d.DB.Exec(ctx, `UPDATE notifications SET attempts = attempts + 1 WHERE id = $1`, j.id); e != nil {
					return e
				}
				continue
			}
		case Push:
			status = "skipped" // FCM integration not wired yet
		}
		if _, err := d.DB.Exec(ctx, `UPDATE notifications SET status = $2 WHERE id = $1`, j.id, status); err != nil {
			return err
		}
	}
	return nil
}

type Handler struct{ d *deps.Deps }

func NewHandler(d *deps.Deps) *Handler { return &Handler{d} }

func (h *Handler) Register(auth *gin.RouterGroup) {
	auth.GET("/notifications", h.list)
	auth.POST("/notifications/:id/read", h.markRead)
}

func (h *Handler) list(c *gin.Context) {
	rows, err := h.d.DB.Query(c, `SELECT id, title, message, created_at, read_at
		FROM notifications WHERE user_id = $1 AND channel = 'in_app' ORDER BY created_at DESC LIMIT 50`, httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, title, msg string
		var created time.Time
		var read *time.Time
		if err := rows.Scan(&id, &title, &msg, &created, &read); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{"id": id, "title": title, "message": msg, "created_at": created, "read_at": read})
	}
	httpx.OK(c, out)
}

func (h *Handler) markRead(c *gin.Context) {
	tag, err := h.d.DB.Exec(c, `UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2 AND read_at IS NULL`,
		c.Param("id"), httpx.UserID(c))
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.OK(c, gin.H{"updated": tag.RowsAffected()})
}
