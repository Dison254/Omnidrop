// Package supabase provides JWT verification (via JWKS or optional legacy HS256 secret)
// and lightweight HTTP helpers for Supabase Auth using only the standard library.
package supabase

import (
	"bytes"
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hmac"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"
)

var (
	ErrInvalidToken = errors.New("invalid supabase token")
	ErrExpiredToken = errors.New("supabase token expired")
	ErrNotConfig    = errors.New("supabase auth is not configured")
)

var b64 = base64.RawURLEncoding

// Claims holds the verified identity fields extracted from a Supabase access token.
type Claims struct {
	Subject      string         `json:"sub"`
	Email        string         `json:"email"`
	Phone        string         `json:"phone"`
	Role         string         `json:"role"`
	Audience     any            `json:"aud"`
	Issuer       string         `json:"iss"`
	Expires      int64          `json:"exp"`
	IssuedAt     int64          `json:"iat"`
	AppMetadata  map[string]any `json:"app_metadata"`
	UserMetadata map[string]any `json:"user_metadata"`
}

func (c Claims) hasAudience(want string) bool {
	switch v := c.Audience.(type) {
	case string:
		return v == want
	case []any:
		for _, item := range v {
			if s, ok := item.(string); ok && s == want {
				return true
			}
		}
	}
	return false
}

// Verifier validates Supabase Auth JWTs using JWKS (ES256 / RS256) and optionally
// a legacy HS256 JWT secret.
type Verifier struct {
	jwksURL   string
	issuer    string
	audience  string
	jwtSecret []byte
	http      *http.Client

	mu        sync.RWMutex
	keys      map[string]any // kid -> *ecdsa.PublicKey | *rsa.PublicKey
	fetchedAt time.Time
	cacheTTL  time.Duration
}

type VerifierOptions struct {
	SupabaseURL string
	JWKSURL     string
	JWTSecret   []byte
	Audience    string
}

func NewVerifier(opts VerifierOptions) *Verifier {
	base := strings.TrimRight(opts.SupabaseURL, "/")
	jwksURL := opts.JWKSURL
	if jwksURL == "" && base != "" {
		jwksURL = base + "/auth/v1/.well-known/jwks.json"
	}
	aud := opts.Audience
	if aud == "" {
		aud = "authenticated"
	}
	issuer := ""
	if base != "" {
		issuer = base + "/auth/v1"
	}
	return &Verifier{
		jwksURL:   jwksURL,
		issuer:    issuer,
		audience:  aud,
		jwtSecret: opts.JWTSecret,
		http:      &http.Client{Timeout: 10 * time.Second},
		keys:      map[string]any{},
		cacheTTL:  time.Hour,
	}
}

func (v *Verifier) Verify(ctx context.Context, tok string, now time.Time) (Claims, error) {
	parts := strings.Split(tok, ".")
	if len(parts) != 3 {
		return Claims{}, ErrInvalidToken
	}
	hdrBytes, err := b64.DecodeString(parts[0])
	if err != nil {
		return Claims{}, ErrInvalidToken
	}
	var hdr struct {
		Alg string `json:"alg"`
		Kid string `json:"kid"`
	}
	if err := json.Unmarshal(hdrBytes, &hdr); err != nil {
		return Claims{}, ErrInvalidToken
	}
	sig, err := b64.DecodeString(parts[2])
	if err != nil {
		return Claims{}, ErrInvalidToken
	}
	signing := parts[0] + "." + parts[1]

	switch hdr.Alg {
	case "HS256":
		if len(v.jwtSecret) == 0 {
			return Claims{}, ErrInvalidToken
		}
		m := hmac.New(sha256.New, v.jwtSecret)
		m.Write([]byte(signing))
		if !hmac.Equal(sig, m.Sum(nil)) {
			return Claims{}, ErrInvalidToken
		}
	case "ES256", "RS256":
		pub, err := v.getKey(ctx, hdr.Kid)
		if err != nil {
			return Claims{}, err
		}
		digest := sha256.Sum256([]byte(signing))
		if hdr.Alg == "ES256" {
			ec, ok := pub.(*ecdsa.PublicKey)
			if !ok || !verifyES256(ec, digest[:], sig) {
				return Claims{}, ErrInvalidToken
			}
		} else {
			rk, ok := pub.(*rsa.PublicKey)
			if !ok || rsa.VerifyPKCS1v15(rk, crypto.SHA256, digest[:], sig) != nil {
				return Claims{}, ErrInvalidToken
			}
		}
	default:
		return Claims{}, ErrInvalidToken
	}

	body, err := b64.DecodeString(parts[1])
	if err != nil {
		return Claims{}, ErrInvalidToken
	}
	var c Claims
	if err := json.Unmarshal(body, &c); err != nil || c.Subject == "" {
		return Claims{}, ErrInvalidToken
	}
	if c.Expires == 0 || now.Unix() >= c.Expires {
		return Claims{}, ErrExpiredToken
	}
	if v.issuer != "" && c.Issuer != v.issuer {
		return Claims{}, ErrInvalidToken
	}
	if v.audience != "" && !c.hasAudience(v.audience) {
		return Claims{}, ErrInvalidToken
	}
	return c, nil
}

// verifyES256 verifies a raw 64-byte IEEE P1363 (r || s) ECDSA P-256 signature.
func verifyES256(pub *ecdsa.PublicKey, digest, sig []byte) bool {
	if len(sig) != 64 {
		return false
	}
	r := new(big.Int).SetBytes(sig[:32])
	s := new(big.Int).SetBytes(sig[32:])
	return ecdsa.Verify(pub, digest, r, s)
}

func (v *Verifier) getKey(ctx context.Context, kid string) (any, error) {
	v.mu.RLock()
	k, ok := v.keys[kid]
	fresh := time.Since(v.fetchedAt) < v.cacheTTL
	v.mu.RUnlock()
	if ok && fresh {
		return k, nil
	}
	if err := v.refreshJWKS(ctx); err != nil {
		if ok {
			// Fall back to stale cached key if Supabase JWKS is momentarily unreachable.
			return k, nil
		}
		return nil, err
	}
	v.mu.RLock()
	defer v.mu.RUnlock()
	if k, ok := v.keys[kid]; ok {
		return k, nil
	}
	return nil, ErrInvalidToken
}

type jwksDoc struct {
	Keys []jwk `json:"keys"`
}

type jwk struct {
	Kty string `json:"kty"`
	Kid string `json:"kid"`
	Alg string `json:"alg"`
	Use string `json:"use"`
	Crv string `json:"crv"`
	X   string `json:"x"`
	Y   string `json:"y"`
	N   string `json:"n"`
	E   string `json:"e"`
}

func (v *Verifier) refreshJWKS(ctx context.Context) error {
	if v.jwksURL == "" {
		return ErrNotConfig
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, v.jwksURL, nil)
	if err != nil {
		return err
	}
	resp, err := v.http.Do(req)
	if err != nil {
		return fmt.Errorf("fetch jwks: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("fetch jwks: status %d", resp.StatusCode)
	}
	var doc jwksDoc
	if err := json.NewDecoder(resp.Body).Decode(&doc); err != nil {
		return fmt.Errorf("decode jwks: %w", err)
	}
	parsed := map[string]any{}
	for _, k := range doc.Keys {
		if k.Kid == "" {
			continue
		}
		switch k.Kty {
		case "EC":
			if k.Crv != "P-256" {
				continue
			}
			xb, err1 := b64.DecodeString(k.X)
			yb, err2 := b64.DecodeString(k.Y)
			if err1 != nil || err2 != nil {
				continue
			}
			parsed[k.Kid] = &ecdsa.PublicKey{
				Curve: elliptic.P256(),
				X:     new(big.Int).SetBytes(xb),
				Y:     new(big.Int).SetBytes(yb),
			}
		case "RSA":
			nb, err1 := b64.DecodeString(k.N)
			eb, err2 := b64.DecodeString(k.E)
			if err1 != nil || err2 != nil {
				continue
			}
			e := new(big.Int).SetBytes(eb)
			parsed[k.Kid] = &rsa.PublicKey{
				N: new(big.Int).SetBytes(nb),
				E: int(e.Int64()),
			}
		}
	}
	v.mu.Lock()
	v.keys = parsed
	v.fetchedAt = time.Now()
	v.mu.Unlock()
	return nil
}

// Client calls Supabase Auth REST APIs (GoTrue) for user management and token operations.
type Client struct {
	baseURL        string
	publishableKey string
	secretKey      string
	http           *http.Client
}

func NewClient(supabaseURL, publishableKey, secretKey string) *Client {
	return &Client{
		baseURL:        strings.TrimRight(supabaseURL, "/"),
		publishableKey: publishableKey,
		secretKey:      secretKey,
		http:           &http.Client{Timeout: 15 * time.Second},
	}
}

func (c *Client) Configured() bool {
	return c != nil && c.baseURL != "" && c.publishableKey != ""
}

func (c *Client) AdminConfigured() bool {
	return c != nil && c.baseURL != "" && c.secretKey != ""
}

type APIError struct {
	Status  int
	Code    string
	Message string
}

func (e *APIError) Error() string {
	if e.Message != "" {
		return e.Message
	}
	return fmt.Sprintf("supabase auth error (status %d)", e.Status)
}

type AuthUser struct {
	ID    string `json:"id"`
	Email string `json:"email"`
	Phone string `json:"phone"`
}

type Session struct {
	AccessToken  string   `json:"access_token"`
	RefreshToken string   `json:"refresh_token"`
	ExpiresIn    int      `json:"expires_in"`
	TokenType    string   `json:"token_type"`
	User         AuthUser `json:"user"`
}

func (c *Client) doJSON(ctx context.Context, method, path, apiKey, bearer string, body any, out any) error {
	if c == nil || c.baseURL == "" {
		return ErrNotConfig
	}
	var rdr io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		rdr = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, rdr)
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	if apiKey != "" {
		req.Header.Set("apikey", apiKey)
	}
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 400 {
		var eb struct {
			Code      string `json:"error_code"`
			Error     string `json:"error"`
			Msg       string `json:"msg"`
			ErrorDesc string `json:"error_description"`
			Message   string `json:"message"`
		}
		_ = json.Unmarshal(raw, &eb)
		msg := eb.Msg
		if msg == "" {
			msg = eb.Message
		}
		if msg == "" {
			msg = eb.ErrorDesc
		}
		if msg == "" {
			msg = eb.Error
		}
		return &APIError{Status: resp.StatusCode, Code: eb.Code, Message: msg}
	}
	if out != nil && len(raw) > 0 {
		return json.Unmarshal(raw, out)
	}
	return nil
}

type CreateUserInput struct {
	Email        string         `json:"email,omitempty"`
	Phone        string         `json:"phone,omitempty"`
	Password     string         `json:"password"`
	EmailConfirm bool           `json:"email_confirm"`
	PhoneConfirm bool           `json:"phone_confirm"`
	UserMetadata map[string]any `json:"user_metadata,omitempty"`
	AppMetadata  map[string]any `json:"app_metadata,omitempty"`
}

// CreateAdminUser creates a user via Supabase Auth Admin API.
func (c *Client) CreateAdminUser(ctx context.Context, in CreateUserInput) (AuthUser, error) {
	if !c.AdminConfigured() {
		return AuthUser{}, ErrNotConfig
	}
	var u AuthUser
	err := c.doJSON(ctx, http.MethodPost, "/auth/v1/admin/users", c.secretKey, c.secretKey, in, &u)
	return u, err
}

// DeleteAdminUser removes a Supabase Auth user (used to roll back if local DB insert fails).
func (c *Client) DeleteAdminUser(ctx context.Context, authID string) error {
	if !c.AdminConfigured() {
		return ErrNotConfig
	}
	return c.doJSON(ctx, http.MethodDelete, "/auth/v1/admin/users/"+authID, c.secretKey, c.secretKey, nil, nil)
}

// SignInWithPassword exchanges email or phone + password for a Supabase session.
func (c *Client) SignInWithPassword(ctx context.Context, email, phone, password string) (Session, error) {
	if !c.Configured() {
		return Session{}, ErrNotConfig
	}
	payload := map[string]string{"password": password}
	if email != "" {
		payload["email"] = email
	} else {
		payload["phone"] = phone
	}
	var s Session
	err := c.doJSON(ctx, http.MethodPost, "/auth/v1/token?grant_type=password", c.publishableKey, "", payload, &s)
	return s, err
}

// Refresh exchanges a Supabase refresh token for a new session.
func (c *Client) Refresh(ctx context.Context, refreshToken string) (Session, error) {
	if !c.Configured() {
		return Session{}, ErrNotConfig
	}
	var s Session
	err := c.doJSON(ctx, http.MethodPost, "/auth/v1/token?grant_type=refresh_token", c.publishableKey, "", map[string]string{
		"refresh_token": refreshToken,
	}, &s)
	return s, err
}

// Logout revokes the current Supabase session associated with the bearer access token.
func (c *Client) Logout(ctx context.Context, accessToken string) error {
	if !c.Configured() {
		return ErrNotConfig
	}
	return c.doJSON(ctx, http.MethodPost, "/auth/v1/logout", c.publishableKey, accessToken, nil, nil)
}

// Recover sends a Supabase password recovery email.
func (c *Client) Recover(ctx context.Context, email string) error {
	if !c.Configured() {
		return ErrNotConfig
	}
	return c.doJSON(ctx, http.MethodPost, "/auth/v1/recover", c.publishableKey, "", map[string]string{"email": email}, nil)
}
