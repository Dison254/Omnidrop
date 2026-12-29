// Package httpx holds small response and context helpers shared by every handler.
package httpx

import (
	"log/slog"
	"net/http"

	"github.com/gin-gonic/gin"
)

const (
	ctxUserID    = "user_id"
	ctxRole      = "role"
	ctxAuthID    = "auth_id"
	ctxAuthEmail = "auth_email"
	ctxAuthPhone = "auth_phone"
)

type errorBody struct {
	Error struct {
		Code    string `json:"code"`
		Message string `json:"message"`
	} `json:"error"`
}

func Fail(c *gin.Context, status int, code, message string) {
	var b errorBody
	b.Error.Code = code
	b.Error.Message = message
	c.AbortWithStatusJSON(status, b)
}

func BadRequest(c *gin.Context, message string) {
	Fail(c, http.StatusBadRequest, "bad_request", message)
}
func NotFound(c *gin.Context, what string) {
	Fail(c, http.StatusNotFound, "not_found", what+" not found")
}
func Forbidden(c *gin.Context) {
	Fail(c, http.StatusForbidden, "forbidden", "you do not have access to this resource")
}
func Conflict(c *gin.Context, code, msg string) { Fail(c, http.StatusConflict, code, msg) }

// Internal logs the real error and returns a generic message so internals never leak to clients.
func Internal(c *gin.Context, log *slog.Logger, err error) {
	log.Error("request failed", "path", c.FullPath(), "err", err)
	Fail(c, http.StatusInternalServerError, "internal", "something went wrong")
}

func OK(c *gin.Context, data any)      { c.JSON(http.StatusOK, gin.H{"data": data}) }
func Created(c *gin.Context, data any) { c.JSON(http.StatusCreated, gin.H{"data": data}) }

func SetIdentity(c *gin.Context, userID, role string) {
	c.Set(ctxUserID, userID)
	c.Set(ctxRole, role)
}

func SetAuthClaims(c *gin.Context, authID, email, phone string) {
	c.Set(ctxAuthID, authID)
	c.Set(ctxAuthEmail, email)
	c.Set(ctxAuthPhone, phone)
}

func UserID(c *gin.Context) string    { return c.GetString(ctxUserID) }
func Role(c *gin.Context) string      { return c.GetString(ctxRole) }
func AuthID(c *gin.Context) string    { return c.GetString(ctxAuthID) }
func AuthEmail(c *gin.Context) string { return c.GetString(ctxAuthEmail) }
func AuthPhone(c *gin.Context) string { return c.GetString(ctxAuthPhone) }
