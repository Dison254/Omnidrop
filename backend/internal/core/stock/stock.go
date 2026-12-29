// Package stock is the reference model for the inventory invariant:
// available = physical - reserved, and neither may go negative.
// The SQL in the inventory repository enforces the same rules atomically; these functions
// document and test them.
package stock

import "errors"

var (
	ErrInsufficient = errors.New("insufficient available stock")
	ErrBadQuantity  = errors.New("quantity must be positive")
	ErrOverRelease  = errors.New("cannot release more than is reserved")
)

type Level struct {
	Physical int
	Reserved int
}

func (l Level) Available() int { return l.Physical - l.Reserved }

func (l Level) Valid() bool { return l.Physical >= 0 && l.Reserved >= 0 && l.Reserved <= l.Physical }

func (l Level) Reserve(q int) (Level, error) {
	if q <= 0 {
		return l, ErrBadQuantity
	}
	if l.Available() < q {
		return l, ErrInsufficient
	}
	l.Reserved += q
	return l, nil
}

// Release frees a reservation (cancellation or expiry). Stock stays on the shelf.
func (l Level) Release(q int) (Level, error) {
	if q <= 0 {
		return l, ErrBadQuantity
	}
	if q > l.Reserved {
		return l, ErrOverRelease
	}
	l.Reserved -= q
	return l, nil
}

// Commit turns a reservation into a sale: the item leaves physical stock.
func (l Level) Commit(q int) (Level, error) {
	if q <= 0 {
		return l, ErrBadQuantity
	}
	if q > l.Reserved {
		return l, ErrOverRelease
	}
	l.Reserved -= q
	l.Physical -= q
	return l, nil
}

func (l Level) LowStock(threshold int) bool { return l.Available() <= threshold }
