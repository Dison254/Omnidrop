package paymentstate

import "testing"

const okBody = `{"Body":{"stkCallback":{"MerchantRequestID":"29115-34620561-1","CheckoutRequestID":"ws_CO_191220191020363925","ResultCode":0,"ResultDesc":"The service request is processed successfully.","CallbackMetadata":{"Item":[{"Name":"Amount","Value":1.00},{"Name":"MpesaReceiptNumber","Value":"NLJ7RT61SV"},{"Name":"TransactionDate","Value":20191219102115},{"Name":"PhoneNumber","Value":254708374149}]}}}}`

const failBody = `{"Body":{"stkCallback":{"MerchantRequestID":"1","CheckoutRequestID":"ws_CO_2","ResultCode":1032,"ResultDesc":"Request cancelled by user"}}}`

func TestParseSuccess(t *testing.T) {
	r, err := ParseSTKCallback([]byte(okBody))
	if err != nil {
		t.Fatal(err)
	}
	if !r.Success() || r.CheckoutRequestID != "ws_CO_191220191020363925" || r.Receipt != "NLJ7RT61SV" ||
		r.AmountMinor != 100 || r.Phone != "254708374149" {
		t.Fatalf("unexpected parse: %+v", r)
	}
	if err := Verify(r, 100); err != nil {
		t.Fatalf("verify exact: %v", err)
	}
	if err := Verify(r, 150); err != ErrAmountMismatch {
		t.Fatalf("underpayment should fail, got %v", err)
	}
	if err := Verify(r, 50); err != nil {
		t.Fatalf("overpayment accepted, got %v", err)
	}
}

func TestParseFailure(t *testing.T) {
	r, err := ParseSTKCallback([]byte(failBody))
	if err != nil {
		t.Fatal(err)
	}
	if r.Success() {
		t.Fatal("1032 must not be success")
	}
	if err := Verify(r, 100); err != ErrNotSuccessful {
		t.Fatalf("got %v", err)
	}
}

func TestParseMalformed(t *testing.T) {
	for _, b := range []string{``, `not json`, `{}`, `{"Body":{"stkCallback":{"ResultCode":0}}}`} {
		if _, err := ParseSTKCallback([]byte(b)); err == nil {
			t.Errorf("expected error for %q", b)
		}
	}
}

func TestSuccessWithoutReceiptRejected(t *testing.T) {
	if err := Verify(STKResult{ResultCode: 0, AmountMinor: 100}, 100); err != ErrNoReceipt {
		t.Fatalf("got %v", err)
	}
}

func TestStateMachine(t *testing.T) {
	if !CanTransition(Pending, Paid) || !CanTransition(Paid, Refunded) || !CanTransition(Failed, Paid) {
		t.Fatal("expected transitions missing")
	}
	if CanTransition(Refunded, Paid) || CanTransition(Paid, Pending) || CanTransition(Pending, Refunded) {
		t.Fatal("illegal transitions allowed")
	}
}
