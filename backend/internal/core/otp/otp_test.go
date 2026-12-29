package otp

import (
	"testing"
	"time"
)

var secret = []byte("test-secret")

func TestGenerateFormat(t *testing.T) {
	for i := 0; i < 200; i++ {
		c, err := Generate()
		if err != nil || len(c) != Digits {
			t.Fatalf("bad code %q %v", c, err)
		}
		for _, r := range c {
			if r < '0' || r > '9' {
				t.Fatalf("non-digit in %q", c)
			}
		}
	}
}

func TestCheck(t *testing.T) {
	now := time.Now()
	st := State{Hash: Hash(secret, "d1", "123456"), ExpiresAt: now.Add(time.Hour)}

	if Check(st, now, secret, "d1", "123456") != OK {
		t.Error("correct code rejected")
	}
	if Check(st, now, secret, "d1", "000000") != Wrong {
		t.Error("wrong code accepted")
	}
	if Check(st, now, secret, "d2", "123456") != Wrong {
		t.Error("code verified against a different delivery")
	}
	if Check(st, now.Add(2*time.Hour), secret, "d1", "123456") != Expired {
		t.Error("expired code accepted")
	}
	st.Attempts = MaxAttempts
	if Check(st, now, secret, "d1", "123456") != Locked {
		t.Error("locked state must reject even the correct code")
	}
	if Check(State{}, now, secret, "d1", "123456") != Expired {
		t.Error("empty state must not verify")
	}
}
