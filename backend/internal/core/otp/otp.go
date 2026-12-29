// Package otp implements the delivery OTP: 6 digits, stored only as an HMAC, time-limited,
// and locked after repeated wrong attempts (blueprint module 10).
package otp

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"math/big"
	"time"
)

const (
	Digits      = 6
	MaxAttempts = 5
)

type Result int

const (
	OK Result = iota
	Wrong
	Expired
	Locked
)

func (r Result) String() string {
	return [...]string{"ok", "wrong", "expired", "locked"}[r]
}

// Generate returns a uniformly random zero-padded 6-digit code.
func Generate() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return "", err
	}
	s := n.String()
	for len(s) < Digits {
		s = "0" + s
	}
	return s, nil
}

// Hash binds the code to its delivery so a code for one order cannot verify another.
func Hash(secret []byte, deliveryID, code string) string {
	m := hmac.New(sha256.New, secret)
	m.Write([]byte(deliveryID))
	m.Write([]byte{0})
	m.Write([]byte(code))
	return hex.EncodeToString(m.Sum(nil))
}

type State struct {
	Hash      string
	ExpiresAt time.Time
	Attempts  int
}

// Check evaluates a submitted code. The caller must persist the incremented attempt count
// whenever the result is Wrong, in the same transaction, and must not reveal which check failed
// beyond the Result.
func Check(s State, now time.Time, secret []byte, deliveryID, submitted string) Result {
	if s.Attempts >= MaxAttempts {
		return Locked
	}
	if s.Hash == "" || now.After(s.ExpiresAt) {
		return Expired
	}
	if hmac.Equal([]byte(Hash(secret, deliveryID, submitted)), []byte(s.Hash)) {
		return OK
	}
	return Wrong
}
