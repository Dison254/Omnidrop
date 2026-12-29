package token

import (
	"strings"
	"testing"
	"time"
)

var secret = []byte("s3cret")

func TestRoundTrip(t *testing.T) {
	now := time.Now()
	tok, err := Sign(Claims{Subject: "u1", Role: "admin", Issued: now.Unix(), Expires: now.Add(time.Minute).Unix()}, secret)
	if err != nil {
		t.Fatal(err)
	}
	c, err := Parse(tok, secret, now)
	if err != nil || c.Subject != "u1" || c.Role != "admin" {
		t.Fatalf("%+v %v", c, err)
	}
}

func TestRejects(t *testing.T) {
	now := time.Now()
	tok, _ := Sign(Claims{Subject: "u1", Role: "customer", Expires: now.Add(time.Minute).Unix()}, secret)

	if _, err := Parse(tok, []byte("other"), now); err != ErrInvalid {
		t.Errorf("wrong secret: %v", err)
	}
	if _, err := Parse(tok, secret, now.Add(2*time.Minute)); err != ErrExpired {
		t.Errorf("expired: %v", err)
	}
	parts := strings.Split(tok, ".")
	// Tampered payload keeps the old signature and must fail.
	forged := parts[0] + "." + enc.EncodeToString([]byte(`{"sub":"u1","role":"admin","exp":9999999999}`)) + "." + parts[2]
	if _, err := Parse(forged, secret, now); err != ErrInvalid {
		t.Errorf("tampered payload: %v", err)
	}
	// alg=none must never be accepted.
	none := enc.EncodeToString([]byte(`{"alg":"none","typ":"JWT"}`)) + "." + parts[1] + "."
	if _, err := Parse(none, secret, now); err != ErrInvalid {
		t.Errorf("alg none: %v", err)
	}
	for _, bad := range []string{"", "a.b", "a.b.c", "...."} {
		if _, err := Parse(bad, secret, now); err != ErrInvalid {
			t.Errorf("garbage %q: %v", bad, err)
		}
	}
}
