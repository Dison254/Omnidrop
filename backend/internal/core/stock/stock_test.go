package stock

import "testing"

func TestReserveReleaseCommit(t *testing.T) {
	l := Level{Physical: 10}
	l, err := l.Reserve(4)
	if err != nil || l.Available() != 6 {
		t.Fatalf("reserve: %+v %v", l, err)
	}
	if _, err := l.Reserve(7); err != ErrInsufficient {
		t.Fatalf("oversell allowed: %v", err)
	}
	l, _ = l.Release(1)
	if l.Reserved != 3 || l.Physical != 10 {
		t.Fatalf("release: %+v", l)
	}
	l, err = l.Commit(3)
	if err != nil || l.Physical != 7 || l.Reserved != 0 || !l.Valid() {
		t.Fatalf("commit: %+v %v", l, err)
	}
	if _, err := l.Commit(1); err != ErrOverRelease {
		t.Fatalf("commit without reservation: %v", err)
	}
	if _, err := l.Reserve(0); err != ErrBadQuantity {
		t.Fatalf("zero qty: %v", err)
	}
}

func TestInvariantHoldsUnderSequence(t *testing.T) {
	l := Level{Physical: 5}
	for i := 0; i < 20; i++ {
		if n, err := l.Reserve(1); err == nil {
			l = n
		}
		if !l.Valid() {
			t.Fatalf("invariant broken: %+v", l)
		}
	}
	if l.Reserved != 5 {
		t.Fatalf("exactly 5 reservations should succeed, got %d", l.Reserved)
	}
}

func TestLowStock(t *testing.T) {
	if !(Level{Physical: 5, Reserved: 3}).LowStock(3) || (Level{Physical: 10}).LowStock(3) {
		t.Fatal("low stock logic wrong")
	}
}
