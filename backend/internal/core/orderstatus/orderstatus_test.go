package orderstatus

import "testing"

func TestTransitions(t *testing.T) {
	ok := [][2]Status{
		{PendingConfirmation, Confirmed}, {Confirmed, Processing}, {Processing, ReadyForDispatch},
		{ReadyForDispatch, RiderAssigned}, {RiderAssigned, OutForDelivery}, {OutForDelivery, Delivered},
		{PendingConfirmation, Cancelled}, {RiderAssigned, ReadyForDispatch},
	}
	for _, p := range ok {
		if !CanTransition(p[0], p[1]) {
			t.Errorf("%s -> %s should be allowed", p[0], p[1])
		}
	}
	bad := [][2]Status{
		{PendingConfirmation, Delivered}, {Delivered, Cancelled}, {Cancelled, Confirmed},
		{Confirmed, OutForDelivery}, {Delivered, OutForDelivery},
	}
	for _, p := range bad {
		if CanTransition(p[0], p[1]) {
			t.Errorf("%s -> %s should be rejected", p[0], p[1])
		}
	}
}

func TestCustomerCancel(t *testing.T) {
	for _, s := range []Status{PendingConfirmation, Confirmed, Processing, ReadyForDispatch, RiderAssigned} {
		if !CustomerCanCancel(s) {
			t.Errorf("%s should be cancellable", s)
		}
	}
	for _, s := range []Status{OutForDelivery, Delivered, Cancelled} {
		if CustomerCanCancel(s) {
			t.Errorf("%s should not be customer-cancellable", s)
		}
	}
}
