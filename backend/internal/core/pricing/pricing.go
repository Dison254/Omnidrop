// Package pricing computes order totals. It is the only place totals are calculated:
// the frontend never supplies prices (blueprint 10.1). All amounts are int64 minor units.
package pricing

import "errors"

var (
	ErrEmptyOrder   = errors.New("order has no items")
	ErrBadQuantity  = errors.New("quantity must be between 1 and 100")
	ErrBadPrice     = errors.New("unit price must not be negative")
	ErrBelowMinimum = errors.New("order total is below the coupon minimum")
	ErrBadCoupon    = errors.New("invalid coupon definition")
	MaxLineQuantity = 100
)

type Line struct {
	UnitPrice int64
	Quantity  int
}

type Coupon struct {
	Type         string // "percent" or "fixed"
	Value        int64  // percent 1-100, or minor units
	MinimumOrder int64
	MaxDiscount  int64 // 0 means no cap
}

type Totals struct {
	Subtotal    int64
	Discount    int64
	DeliveryFee int64
	Total       int64
}

// Compute returns the order totals. Discounts never exceed the subtotal; the delivery fee is not discounted.
func Compute(lines []Line, coupon *Coupon, deliveryFee int64) (Totals, error) {
	if len(lines) == 0 {
		return Totals{}, ErrEmptyOrder
	}
	if deliveryFee < 0 {
		return Totals{}, ErrBadPrice
	}
	var subtotal int64
	for _, l := range lines {
		if l.Quantity < 1 || l.Quantity > MaxLineQuantity {
			return Totals{}, ErrBadQuantity
		}
		if l.UnitPrice < 0 {
			return Totals{}, ErrBadPrice
		}
		subtotal += l.UnitPrice * int64(l.Quantity)
	}

	var discount int64
	if coupon != nil {
		if subtotal < coupon.MinimumOrder {
			return Totals{}, ErrBelowMinimum
		}
		switch coupon.Type {
		case "percent":
			if coupon.Value < 1 || coupon.Value > 100 {
				return Totals{}, ErrBadCoupon
			}
			discount = subtotal * coupon.Value / 100
		case "fixed":
			if coupon.Value < 1 {
				return Totals{}, ErrBadCoupon
			}
			discount = coupon.Value
		default:
			return Totals{}, ErrBadCoupon
		}
		if coupon.MaxDiscount > 0 && discount > coupon.MaxDiscount {
			discount = coupon.MaxDiscount
		}
		if discount > subtotal {
			discount = subtotal
		}
	}

	return Totals{
		Subtotal:    subtotal,
		Discount:    discount,
		DeliveryFee: deliveryFee,
		Total:       subtotal - discount + deliveryFee,
	}, nil
}

// DeliveryFee returns what the customer pays for a zone.
func DeliveryFee(isFree bool, zoneFee int64) int64 {
	if isFree {
		return 0
	}
	return zoneFee
}
