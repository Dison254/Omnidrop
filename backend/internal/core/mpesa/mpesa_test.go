package mpesa

import (
	"testing"
	"time"
)

func TestTimestampUsesEAT(t *testing.T) {
	utc := time.Date(2026, 12, 19, 8, 41, 5, 0, time.UTC)
	if got := Timestamp(utc); got != "20261219114105" {
		t.Fatalf("got %s", got)
	}
}

func TestPassword(t *testing.T) {
	// base64("174379" + "pass" + "20261219114105")
	if got := Password("174379", "pass", "20261219114105"); got != "MTc0Mzc5cGFzczIwMjYxMjE5MTE0MTA1" {
		t.Fatalf("got %s", got)
	}
}

func TestWholeShillings(t *testing.T) {
	if a, ok := WholeShillings(3500000); !ok || a != 35000 {
		t.Fatal("35,000 KES should convert")
	}
	if _, ok := WholeShillings(3500050); ok {
		t.Fatal("fractional shillings must be rejected")
	}
	if _, ok := WholeShillings(0); ok {
		t.Fatal("zero must be rejected")
	}
}
