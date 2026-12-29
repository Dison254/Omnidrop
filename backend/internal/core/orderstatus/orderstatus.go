// Package orderstatus is the single definition of which order status changes are legal.
package orderstatus

type Status string

const (
	PendingConfirmation Status = "pending_confirmation"
	Confirmed           Status = "confirmed"
	Processing          Status = "processing"
	ReadyForDispatch    Status = "ready_for_dispatch"
	RiderAssigned       Status = "rider_assigned"
	OutForDelivery      Status = "out_for_delivery"
	Delivered           Status = "delivered"
	Cancelled           Status = "cancelled"
)

var next = map[Status][]Status{
	PendingConfirmation: {Confirmed, Cancelled},
	Confirmed:           {Processing, Cancelled},
	Processing:          {ReadyForDispatch, Cancelled},
	ReadyForDispatch:    {RiderAssigned, Cancelled},
	// A rider may reject, which sends the order back to ready_for_dispatch.
	RiderAssigned:  {OutForDelivery, ReadyForDispatch, Cancelled},
	OutForDelivery: {Delivered, RiderAssigned, Cancelled},
	Delivered:      {},
	Cancelled:      {},
}

func CanTransition(from, to Status) bool {
	for _, s := range next[from] {
		if s == to {
			return true
		}
	}
	return false
}

// CustomerCanCancel is true before dispatch (blueprint 2.7). After dispatch the customer
// must go through support and an admin decision.
func CustomerCanCancel(s Status) bool {
	switch s {
	case PendingConfirmation, Confirmed, Processing, ReadyForDispatch, RiderAssigned:
		return true
	}
	return false
}

func IsTerminal(s Status) bool { return s == Delivered || s == Cancelled }

func Valid(s Status) bool { _, ok := next[s]; return ok }
