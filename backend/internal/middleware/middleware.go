package middleware

import (
	"log/slog"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/sparkdrop/backend/internal/httpx"
	"github.com/sparkdrop/backend/internal/integrations/supabase"
)

func bearerToken(c *gin.Context) (string, bool) {
	h := c.GetHeader("Authorization")
	if !strings.HasPrefix(h, "Bearer ") {
		return "", false
	}
	t := strings.TrimSpace(strings.TrimPrefix(h, "Bearer "))
	return t, t != ""
}

// SupabaseToken verifies the Supabase bearer JWT without requiring a local profile row yet.
// Used by POST /auth/sync so clients that sign up directly with Supabase Auth can create their profile.
func SupabaseToken(verifier *supabase.Verifier) gin.HandlerFunc {
	return func(c *gin.Context) {
		tok, ok := bearerToken(c)
		if !ok {
			httpx.Fail(c, http.StatusUnauthorized, "unauthorized", "missing bearer token")
			return
		}
		claims, err := verifier.Verify(c.Request.Context(), tok, time.Now())
		if err != nil {
			httpx.Fail(c, http.StatusUnauthorized, "unauthorized", "invalid or expired token")
			return
		}
		httpx.SetAuthClaims(c, claims.Subject, claims.Email, claims.Phone)
		c.Next()
	}
}

// Auth validates the Supabase bearer access token and loads the user's canonical id, role, and
// active status from public.users so role/status changes take effect immediately.
func Auth(verifier *supabase.Verifier, db *pgxpool.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		tok, ok := bearerToken(c)
		if !ok {
			httpx.Fail(c, http.StatusUnauthorized, "unauthorized", "missing bearer token")
			return
		}
		claims, err := verifier.Verify(c.Request.Context(), tok, time.Now())
		if err != nil {
			httpx.Fail(c, http.StatusUnauthorized, "unauthorized", "invalid or expired token")
			return
		}
		var userID, role, status string
		err = db.QueryRow(c.Request.Context(),
			`SELECT id, role::text, status::text FROM users WHERE auth_id = $1 AND deleted_at IS NULL`,
			claims.Subject).Scan(&userID, &role, &status)
		if err != nil {
			httpx.Fail(c, http.StatusUnauthorized, "profile_missing", "account profile not found; complete signup via /api/v1/auth/sync")
			return
		}
		if status != "active" {
			httpx.Fail(c, http.StatusForbidden, "account_disabled", "this account is not active")
			return
		}
		httpx.SetAuthClaims(c, claims.Subject, claims.Email, claims.Phone)
		httpx.SetIdentity(c, userID, role)
		c.Next()
	}
}

// RequireRole allows only the listed roles. Role comes from the signed token; handlers that
// change money or stock still re-check ownership in SQL.
func RequireRole(roles ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		r := httpx.Role(c)
		for _, allowed := range roles {
			if r == allowed {
				c.Next()
				return
			}
		}
		httpx.Forbidden(c)
	}
}

// Recover turns panics into a 500 without leaking details.
func Recover(log *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		defer func() {
			if rec := recover(); rec != nil {
				log.Error("panic", "path", c.Request.URL.Path, "panic", rec)
				httpx.Fail(c, http.StatusInternalServerError, "internal", "something went wrong")
			}
		}()
		c.Next()
	}
}

func RequestLog(log *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		c.Next()
		path := c.FullPath()
		if path == "" {
			path = c.Request.URL.Path
		}
		log.Info(c.Request.Method+" "+path,
			"status", c.Writer.Status(),
			"ms", time.Since(start).Milliseconds(),
			"ip", c.ClientIP(),
		)
	}
}

func CORS(origins []string) gin.HandlerFunc {
	allowed := map[string]bool{}
	for _, o := range origins {
		allowed[o] = true
	}
	return func(c *gin.Context) {
		if o := c.GetHeader("Origin"); o != "" && allowed[o] {
			h := c.Writer.Header()
			h.Set("Access-Control-Allow-Origin", o)
			h.Set("Vary", "Origin")
			h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type, Idempotency-Key")
			h.Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		}
		if c.Request.Method == http.MethodOptions {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	}
}

// RateLimit is a per-IP token bucket kept in memory: enough for a single instance.
// Move to Redis or the edge when the API runs on more than one instance.
func RateLimit(perMinute int, burst int) gin.HandlerFunc {
	type bucket struct {
		tokens float64
		last   time.Time
	}
	var (
		mu      sync.Mutex
		buckets = map[string]*bucket{}
		rate    = float64(perMinute) / 60.0
	)
	go func() {
		for range time.Tick(5 * time.Minute) {
			mu.Lock()
			for k, b := range buckets {
				if time.Since(b.last) > 10*time.Minute {
					delete(buckets, k)
				}
			}
			mu.Unlock()
		}
	}()
	return func(c *gin.Context) {
		ip, _, err := net.SplitHostPort(c.Request.RemoteAddr)
		if err != nil {
			ip = c.ClientIP()
		}
		now := time.Now()
		mu.Lock()
		b, ok := buckets[ip]
		if !ok {
			b = &bucket{tokens: float64(burst), last: now}
			buckets[ip] = b
		}
		b.tokens += now.Sub(b.last).Seconds() * rate
		if b.tokens > float64(burst) {
			b.tokens = float64(burst)
		}
		b.last = now
		allowed := b.tokens >= 1
		if allowed {
			b.tokens--
		}
		mu.Unlock()
		if !allowed {
			httpx.Fail(c, http.StatusTooManyRequests, "rate_limited", "too many requests, slow down")
			return
		}
		c.Next()
	}
}
