package supabase

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func signES256(t *testing.T, priv *ecdsa.PrivateKey, kid string, claims Claims) string {
	t.Helper()
	hdr, _ := json.Marshal(map[string]string{"alg": "ES256", "typ": "JWT", "kid": kid})
	body, _ := json.Marshal(claims)
	signing := b64.EncodeToString(hdr) + "." + b64.EncodeToString(body)
	digest := sha256.Sum256([]byte(signing))
	r, s, err := ecdsa.Sign(rand.Reader, priv, digest[:])
	if err != nil {
		t.Fatal(err)
	}
	sig := make([]byte, 64)
	rb, sb := r.Bytes(), s.Bytes()
	copy(sig[32-len(rb):32], rb)
	copy(sig[64-len(sb):64], sb)
	return signing + "." + b64.EncodeToString(sig)
}

func signHS256(t *testing.T, secret []byte, claims Claims) string {
	t.Helper()
	hdr, _ := json.Marshal(map[string]string{"alg": "HS256", "typ": "JWT"})
	body, _ := json.Marshal(claims)
	signing := b64.EncodeToString(hdr) + "." + b64.EncodeToString(body)
	m := hmac.New(sha256.New, secret)
	m.Write([]byte(signing))
	return signing + "." + b64.EncodeToString(m.Sum(nil))
}

func TestVerifyES256ViaJWKS(t *testing.T) {
	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		doc := jwksDoc{
			Keys: []jwk{{
				Kty: "EC",
				Kid: "key-1",
				Alg: "ES256",
				Use: "sig",
				Crv: "P-256",
				X:   b64.EncodeToString(priv.PublicKey.X.Bytes()),
				Y:   b64.EncodeToString(priv.PublicKey.Y.Bytes()),
			}},
		}
		_ = json.NewEncoder(w).Encode(doc)
	}))
	defer srv.Close()

	now := time.Now()
	baseURL := "https://example.supabase.co"
	v := NewVerifier(VerifierOptions{
		SupabaseURL: baseURL,
		JWKSURL:     srv.URL,
	})

	tok := signES256(t, priv, "key-1", Claims{
		Subject:  "user-uuid-123",
		Email:    "customer@example.com",
		Audience: "authenticated",
		Issuer:   baseURL + "/auth/v1",
		IssuedAt: now.Unix(),
		Expires:  now.Add(time.Hour).Unix(),
	})

	got, err := v.Verify(context.Background(), tok, now)
	if err != nil {
		t.Fatalf("expected valid token, got error: %v", err)
	}
	if got.Subject != "user-uuid-123" || got.Email != "customer@example.com" {
		t.Fatalf("unexpected claims: %+v", got)
	}

	expired := signES256(t, priv, "key-1", Claims{
		Subject:  "user-uuid-123",
		Audience: "authenticated",
		Issuer:   baseURL + "/auth/v1",
		Expires:  now.Add(-time.Minute).Unix(),
	})
	if _, err := v.Verify(context.Background(), expired, now); err != ErrExpiredToken {
		t.Fatalf("expected ErrExpiredToken, got: %v", err)
	}

	wrongIssuer := signES256(t, priv, "key-1", Claims{
		Subject:  "user-uuid-123",
		Audience: "authenticated",
		Issuer:   "https://other.supabase.co/auth/v1",
		Expires:  now.Add(time.Hour).Unix(),
	})
	if _, err := v.Verify(context.Background(), wrongIssuer, now); err != ErrInvalidToken {
		t.Fatalf("expected ErrInvalidToken for wrong issuer, got: %v", err)
	}
}

func TestVerifyHS256Fallback(t *testing.T) {
	secret := []byte("super-secret-legacy-supabase-jwt-key-123456")
	now := time.Now()
	baseURL := "https://example.supabase.co"
	v := NewVerifier(VerifierOptions{
		SupabaseURL: baseURL,
		JWTSecret:   secret,
	})
	tok := signHS256(t, secret, Claims{
		Subject:  "legacy-user",
		Audience: "authenticated",
		Issuer:   baseURL + "/auth/v1",
		Expires:  now.Add(time.Minute).Unix(),
	})
	got, err := v.Verify(context.Background(), tok, now)
	if err != nil {
		t.Fatalf("expected valid HS256 token, got: %v", err)
	}
	if got.Subject != "legacy-user" {
		t.Fatalf("unexpected subject: %s", got.Subject)
	}
}
