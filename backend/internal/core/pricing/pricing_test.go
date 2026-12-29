package pricing

import "testing"

func TestComputeBasic(t *testing.T) {
	lines := []Line{{UnitPrice: 3500000, Quantity: 1}, {UnitPrice: 150000, Quantity: 2}}
	got, err := Compute(lines, nil, 30000)
	if err != nil {
		t.Fatal(err)
	}
	want := Totals{Subtotal: 3800000, Discount: 0, DeliveryFee: 30000, Total: 3830000}
	if got != want {
		t.Fatalf("got %+v want %+v", got, want)
	}
}

func TestComputeCoupons(t *testing.T) {
	lines := []Line{{UnitPrice: 1000000, Quantity: 1}}
	cases := []struct {
		name  string
		c     Coupon
		disc  int64
		errIs error
	}{
		{"percent", Coupon{Type: "percent", Value: 10}, 100000, nil},
		{"percent capped", Coupon{Type: "percent", Value: 50, MaxDiscount: 200000}, 200000, nil},
		{"fixed", Coupon{Type: "fixed", Value: 50000}, 50000, nil},
		{"fixed capped at subtotal", Coupon{Type: "fixed", Value: 9999999}, 1000000, nil},
		{"below minimum", Coupon{Type: "fixed", Value: 100, MinimumOrder: 2000000}, 0, ErrBelowMinimum},
		{"bad percent", Coupon{Type: "percent", Value: 150}, 0, ErrBadCoupon},
		{"bad type", Coupon{Type: "bogus", Value: 1}, 0, ErrBadCoupon},
	}
	for _, tc := range cases {
		c := tc.c
		got, err := Compute(lines, &c, 0)
		if err != tc.errIs {
			t.Errorf("%s: err = %v, want %v", tc.name, err, tc.errIs)
			continue
		}
		if err == nil && (got.Discount != tc.disc || got.Total != 1000000-tc.disc) {
			t.Errorf("%s: got %+v, want discount %d", tc.name, got, tc.disc)
		}
	}
}

func TestComputeRejectsBadInput(t *testing.T) {
	if _, err := Compute(nil, nil, 0); err != ErrEmptyOrder {
		t.Errorf("empty: %v", err)
	}
	if _, err := Compute([]Line{{UnitPrice: 1, Quantity: 0}}, nil, 0); err != ErrBadQuantity {
		t.Errorf("qty 0: %v", err)
	}
	if _, err := Compute([]Line{{UnitPrice: 1, Quantity: 101}}, nil, 0); err != ErrBadQuantity {
		t.Errorf("qty 101: %v", err)
	}
	if _, err := Compute([]Line{{UnitPrice: -1, Quantity: 1}}, nil, 0); err != ErrBadPrice {
		t.Errorf("neg price: %v", err)
	}
	if _, err := Compute([]Line{{UnitPrice: 1, Quantity: 1}}, nil, -5); err != ErrBadPrice {
		t.Errorf("neg fee: %v", err)
	}
}

func TestDeliveryFee(t *testing.T) {
	if DeliveryFee(true, 5000) != 0 || DeliveryFee(false, 5000) != 5000 {
		t.Fatal("delivery fee wrong")
	}
}
