// Package paymentstate holds the payment state machine and the Daraja STK callback parser/verifier.
// An order is paid only when a callback passes Verify, never because an STK push was merely initiated.
package paymentstate

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
)

type Status string

const (
	Pending           Status = "pending"
	Paid              Status = "paid"
	Failed            Status = "failed"
	Cancelled         Status = "cancelled"
	Refunded          Status = "refunded"
	PartiallyRefunded Status = "partially_refunded"
)

var next = map[Status][]Status{
	Pending:           {Paid, Failed, Cancelled},
	Failed:            {Paid}, // a late successful callback can still arrive and reconciliation may confirm it
	Cancelled:         {Paid},
	Paid:              {Refunded, PartiallyRefunded},
	PartiallyRefunded: {Refunded},
	Refunded:          {},
}

func CanTransition(from, to Status) bool {
	for _, s := range next[from] {
		if s == to {
			return true
		}
	}
	return false
}

// STKResult is the parsed content of a Daraja STK Push callback.
type STKResult struct {
	MerchantRequestID string
	CheckoutRequestID string
	ResultCode        int
	ResultDesc        string
	AmountMinor       int64 // KES cents; 0 when the payment failed
	Receipt           string
	Phone             string
}

func (r STKResult) Success() bool { return r.ResultCode == 0 }

type stkEnvelope struct {
	Body struct {
		StkCallback struct {
			MerchantRequestID string `json:"MerchantRequestID"`
			CheckoutRequestID string `json:"CheckoutRequestID"`
			ResultCode        int    `json:"ResultCode"`
			ResultDesc        string `json:"ResultDesc"`
			CallbackMetadata  *struct {
				Item []struct {
					Name  string          `json:"Name"`
					Value json.RawMessage `json:"Value"`
				} `json:"Item"`
			} `json:"CallbackMetadata"`
		} `json:"stkCallback"`
	} `json:"Body"`
}

var ErrMalformed = errors.New("malformed STK callback")

func ParseSTKCallback(body []byte) (STKResult, error) {
	var env stkEnvelope
	if err := json.Unmarshal(body, &env); err != nil {
		return STKResult{}, fmt.Errorf("%w: %v", ErrMalformed, err)
	}
	cb := env.Body.StkCallback
	if cb.CheckoutRequestID == "" {
		return STKResult{}, fmt.Errorf("%w: missing CheckoutRequestID", ErrMalformed)
	}
	res := STKResult{
		MerchantRequestID: cb.MerchantRequestID,
		CheckoutRequestID: cb.CheckoutRequestID,
		ResultCode:        cb.ResultCode,
		ResultDesc:        cb.ResultDesc,
	}
	if cb.CallbackMetadata == nil {
		return res, nil
	}
	for _, it := range cb.CallbackMetadata.Item {
		switch it.Name {
		case "Amount":
			var f float64
			if err := json.Unmarshal(it.Value, &f); err != nil {
				return STKResult{}, fmt.Errorf("%w: amount", ErrMalformed)
			}
			res.AmountMinor = int64(math.Round(f * 100))
		case "MpesaReceiptNumber":
			_ = json.Unmarshal(it.Value, &res.Receipt)
		case "PhoneNumber":
			// Daraja sends this as a number (or sometimes a string).
			var n json.Number
			if err := json.Unmarshal(it.Value, &n); err == nil {
				res.Phone = n.String()
			} else {
				_ = json.Unmarshal(it.Value, &res.Phone)
			}
		}
	}
	return res, nil
}

var (
	ErrNotSuccessful  = errors.New("payment was not successful")
	ErrAmountMismatch = errors.New("paid amount does not match the order")
	ErrNoReceipt      = errors.New("successful callback has no receipt number")
)

// Verify decides whether a callback may mark a payment as paid.
// expectedMinor is the amount recorded on our own payment row, never a value from the callback.
// Underpayment is rejected; an overpayment is accepted and should be flagged for reconciliation.
func Verify(r STKResult, expectedMinor int64) error {
	if !r.Success() {
		return ErrNotSuccessful
	}
	if r.Receipt == "" {
		return ErrNoReceipt
	}
	if r.AmountMinor < expectedMinor {
		return ErrAmountMismatch
	}
	return nil
}
