// Package auth handles authorization and local profile synchronization for Supabase-authenticated users.
//
// Authentication (sign-up, sign-in, session refresh, sign-out, password reset, and email verification)
// is performed directly between clients and Supabase Auth. The Go backend never accepts passwords or
// creates auth credentials; it only verifies Supabase JWTs via JWKS and enforces RBAC from public.users.
package auth

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/sparkdrop/backend/internal/core/otp"
	"github.com/sparkdrop/backend/internal/core/phone"
	"github.com/sparkdrop/backend/internal/database"
	"github.com/sparkdrop/backend/internal/deps"
	"github.com/sparkdrop/backend/internal/httpx"
	"github.com/sparkdrop/backend/internal/middleware"
	"github.com/sparkdrop/backend/internal/modules/notifications"
)

const codeTTL = 10 * time.Minute

type Handler struct {
	d *deps.Deps
}

func NewHandler(d *deps.Deps) *Handler {
	return &Handler{d: d}
}

// Register mounts phone-verification helpers, /auth/sync (verifies Supabase JWT via JWKS only),
// and authenticated /me (verifies Supabase JWT + active local profile and returns canonical role).
// There are intentionally no register/login/refresh/logout/password routes on the Go backend.
func (h *Handler) Register(public *gin.RouterGroup, supaOnly *gin.RouterGroup, authed *gin.RouterGroup) {
	g := public.Group("/auth", middleware.RateLimit(30, 10))
	g.POST("/verify-phone", h.verifyPhone)
	g.POST("/resend-code", h.resendCode)

	supaOnly.POST("/auth/sync", h.syncProfile)
	authed.GET("/me", h.me)
}

// RegisterAdmin mounts admin-only authorization/user-management routes.
// Admins promote/update users who have already signed up directly through Supabase Auth.
func (h *Handler) RegisterAdmin(admin *gin.RouterGroup) {
	admin.GET("/users", h.listUsers)
	admin.PUT("/users/:id/access", h.updateUserAccess)
}

type syncReq struct {
	FullName string `json:"full_name" binding:"omitempty,min=2,max=120"`
	Phone    string `json:"phone" binding:"omitempty"`
}

// syncProfile creates, links, or returns the public.users profile for the caller's verified Supabase JWT.
// Clients call this right after signing up or signing in directly with Supabase Auth.
func (h *Handler) syncProfile(c *gin.Context) {
	var req syncReq
	if err := c.ShouldBindJSON(&req); err != nil && !errors.Is(err, io.EOF) {
		httpx.BadRequest(c, "check full_name and phone")
		return
	}
	authID := httpx.AuthID(c)
	em := strings.ToLower(strings.TrimSpace(httpx.AuthEmail(c)))

	var id, name, role, status string
	var email, phoneNum *string
	var verified bool
	err := h.d.DB.QueryRow(c,
		`SELECT id, full_name, email, phone, role::text, status::text, phone_verified_at IS NOT NULL
		 FROM users WHERE auth_id = $1 AND deleted_at IS NULL`, authID).
		Scan(&id, &name, &email, &phoneNum, &role, &status, &verified)
	if err == nil {
		if status != "active" {
			httpx.Fail(c, http.StatusForbidden, "account_disabled", "this account is not active")
			return
		}
		httpx.OK(c, gin.H{"id": id, "auth_id": authID, "full_name": name, "email": email, "phone": phoneNum, "role": role, "status": status, "phone_verified": verified})
		return
	}
	if !database.IsNotFound(err) {
		httpx.Internal(c, h.d.Log, err)
		return
	}

	// If a pre-seeded profile (e.g. default admin/rider from SQL migration) matches this
	// verified email and has not been linked yet, link its auth_id now.
	if em != "" {
		err = h.d.DB.QueryRow(c,
			`UPDATE users
			    SET auth_id = $1, updated_at = now()
			  WHERE lower(email) = lower($2)
			    AND auth_id IS NULL
			    AND deleted_at IS NULL
			  RETURNING id, full_name, email, phone, role::text, status::text, phone_verified_at IS NOT NULL`,
			authID, em).Scan(&id, &name, &email, &phoneNum, &role, &status, &verified)
		if err == nil {
			if status != "active" {
				httpx.Fail(c, http.StatusForbidden, "account_disabled", "this account is not active")
				return
			}
			httpx.OK(c, gin.H{"id": id, "auth_id": authID, "full_name": name, "email": email, "phone": phoneNum, "role": role, "status": status, "phone_verified": verified})
			return
		}
		if !database.IsNotFound(err) {
			httpx.Internal(c, h.d.Log, err)
			return
		}
	}

	var ph string
	rawPhone := req.Phone
	if rawPhone == "" {
		rawPhone = httpx.AuthPhone(c)
	}
	if strings.TrimSpace(rawPhone) != "" {
		norm, err := phone.Normalize(rawPhone)
		if err != nil {
			httpx.BadRequest(c, "enter a valid Kenyan mobile number or leave phone blank")
			return
		}
		ph = norm
	}
	fullName := strings.TrimSpace(req.FullName)
	if fullName == "" {
		fullName = "Customer"
	}
	if em == "" {
		httpx.BadRequest(c, "email is required to create your profile")
		return
	}

	err = h.d.DB.QueryRow(c,
		`INSERT INTO users (id, auth_id, full_name, email, phone, role) VALUES ($1, $1, $2, $3, NULLIF($4,''), 'customer')
		 RETURNING id, full_name, email, phone, role::text, status::text, phone_verified_at IS NOT NULL`,
		authID, fullName, em, ph).Scan(&id, &name, &email, &phoneNum, &role, &status, &verified)
	if err != nil {
		if database.IsUniqueViolation(err, "") {
			httpx.Conflict(c, "already_registered", "an account with this email already exists")
			return
		}
		httpx.Internal(c, h.d.Log, err)
		return
	}
	httpx.Created(c, gin.H{"id": id, "auth_id": authID, "full_name": name, "email": email, "phone": phoneNum, "role": role, "status": status, "phone_verified": verified})
}

// sendCode creates a 6-digit SMS verification code, stores only its HMAC, and queues the SMS.
func (h *Handler) sendCode(ctx context.Context, userID, purpose string) (string, error) {
	code, err := otp.Generate()
	if err != nil {
		return "", err
	}
	_, err = h.d.DB.Exec(ctx,
		`UPDATE phone_verifications SET consumed_at = now() WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL`, userID, purpose)
	if err != nil {
		return "", err
	}
	_, err = h.d.DB.Exec(ctx,
		`INSERT INTO phone_verifications (user_id, purpose, code_hash, expires_at) VALUES ($1,$2,$3,$4)`,
		userID, purpose, otp.Hash(h.d.Cfg.OTPSecret, userID, code), time.Now().Add(codeTTL))
	if err != nil {
		return "", err
	}
	msg := "Your SparkDrop verification code is " + code + ". It expires in 10 minutes."
	return code, notifications.Enqueue(ctx, h.d.DB, userID, notifications.SMS, "Verification code", msg)
}

func (h *Handler) consumeCode(ctx context.Context, userID, purpose, submitted string) otp.Result {
	var id, hash string
	var expires time.Time
	var attempts int
	err := h.d.DB.QueryRow(ctx,
		`SELECT id, code_hash, expires_at, attempts FROM phone_verifications
		  WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1`,
		userID, purpose).Scan(&id, &hash, &expires, &attempts)
	if err != nil {
		return otp.Expired
	}
	res := otp.Check(otp.State{Hash: hash, ExpiresAt: expires, Attempts: attempts}, time.Now(), h.d.Cfg.OTPSecret, userID, submitted)
	switch res {
	case otp.OK:
		_, _ = h.d.DB.Exec(ctx, `UPDATE phone_verifications SET consumed_at = now() WHERE id = $1`, id)
	case otp.Wrong:
		_, _ = h.d.DB.Exec(ctx, `UPDATE phone_verifications SET attempts = attempts + 1 WHERE id = $1`, id)
	}
	return res
}

func (h *Handler) userIDByPhone(ctx context.Context, raw string) (string, error) {
	ph, err := phone.Normalize(raw)
	if err != nil {
		return "", err
	}
	var id string
	err = h.d.DB.QueryRow(ctx, `SELECT id FROM users WHERE phone = $1 AND deleted_at IS NULL`, ph).Scan(&id)
	return id, err
}

type verifyReq struct {
	Phone string `json:"phone" binding:"required"`
	Code  string `json:"code" binding:"required,len=6"`
}

func (h *Handler) verifyPhone(c *gin.Context) {
	var req verifyReq
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.BadRequest(c, "phone and 6-digit code are required")
		return
	}
	uid, err := h.userIDByPhone(c, req.Phone)
	if err != nil {
		httpx.BadRequest(c, "invalid or expired code")
		return
	}
	switch h.consumeCode(c, uid, "verify_phone", req.Code) {
	case otp.OK:
		if _, err := h.d.DB.Exec(c, `UPDATE users SET phone_verified_at = now(), updated_at = now() WHERE id = $1`, uid); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		httpx.OK(c, gin.H{"verified": true})
	case otp.Locked:
		httpx.Fail(c, http.StatusTooManyRequests, "locked", "too many wrong attempts, request a new code")
	default:
		httpx.BadRequest(c, "invalid or expired code")
	}
}

func (h *Handler) resendCode(c *gin.Context) {
	var req struct {
		Phone string `json:"phone" binding:"required"`
	}
	if c.ShouldBindJSON(&req) == nil {
		if uid, err := h.userIDByPhone(c, req.Phone); err == nil {
			_, _ = h.sendCode(c, uid, "verify_phone")
		}
	}
	c.Status(http.StatusAccepted)
}

func (h *Handler) me(c *gin.Context) {
	var id, authID, name, role, status string
	var email, phoneNum *string
	var verified bool
	err := h.d.DB.QueryRow(c,
		`SELECT id, auth_id, full_name, email, phone, role::text, status::text, phone_verified_at IS NOT NULL
		 FROM users WHERE id = $1 AND deleted_at IS NULL`, httpx.UserID(c)).
		Scan(&id, &authID, &name, &email, &phoneNum, &role, &status, &verified)
	if err != nil {
		httpx.NotFound(c, "account")
		return
	}
	httpx.OK(c, gin.H{
		"id": id, "auth_id": authID, "full_name": name, "email": email,
		"phone": phoneNum, "role": role, "status": status, "phone_verified": verified,
	})
}

func (h *Handler) listUsers(c *gin.Context) {
	rows, err := h.d.DB.Query(c,
		`SELECT id, full_name, email, phone, role::text, status::text, created_at
		 FROM users WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`)
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	defer rows.Close()
	out := []gin.H{}
	for rows.Next() {
		var id, name, role, status string
		var email, phoneNum *string
		var createdAt time.Time
		if err := rows.Scan(&id, &name, &email, &phoneNum, &role, &status, &createdAt); err != nil {
			httpx.Internal(c, h.d.Log, err)
			return
		}
		out = append(out, gin.H{
			"id": id, "full_name": name, "email": email, "phone": phoneNum,
			"role": role, "status": status, "created_at": createdAt,
		})
	}
	httpx.OK(c, out)
}

type updateAccessReq struct {
	Role   string `json:"role" binding:"omitempty,oneof=customer rider admin"`
	Status string `json:"status" binding:"omitempty,oneof=active inactive suspended"`
}

// updateUserAccess lets an admin change the role or active status of an existing user.
// Account creation and password management remain strictly in Supabase Auth.
func (h *Handler) updateUserAccess(c *gin.Context) {
	var req updateAccessReq
	if err := c.ShouldBindJSON(&req); err != nil || (req.Role == "" && req.Status == "") {
		httpx.BadRequest(c, "provide role (customer/rider/admin) and/or status (active/inactive/suspended)")
		return
	}
	targetID := c.Param("id")
	var id, role, status string
	var phoneNum *string
	err := h.d.DB.QueryRow(c,
		`UPDATE users
		    SET role   = COALESCE(NULLIF($2,'')::user_role, role),
		        status = COALESCE(NULLIF($3,'')::user_status, status),
		        updated_at = now()
		  WHERE id = $1 AND deleted_at IS NULL
		  RETURNING id, role::text, status::text, phone`,
		targetID, req.Role, req.Status).Scan(&id, &role, &status, &phoneNum)
	if database.IsNotFound(err) {
		httpx.NotFound(c, "user")
		return
	}
	if err != nil {
		httpx.Internal(c, h.d.Log, err)
		return
	}
	if req.Role == "rider" {
		ph := ""
		if phoneNum != nil {
			ph = *phoneNum
		}
		_, _ = h.d.DB.Exec(c,
			`INSERT INTO riders (user_id, approval_status, availability_status, phone_number)
			 VALUES ($1, 'approved', 'offline', $2) ON CONFLICT (user_id) DO NOTHING`,
			id, ph)
	}
	httpx.OK(c, gin.H{"id": id, "role": role, "status": status})
}
