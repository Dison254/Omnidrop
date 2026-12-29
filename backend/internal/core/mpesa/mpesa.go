// Package mpesa holds the pure Daraja helpers (password, timestamp, amount) used by the integration client.
package mpesa

import (
	"encoding/base64"
	"time"
)

// Timestamp is the Daraja format yyyyMMddHHmmss in East Africa Time.
func Timestamp(t time.Time) string {
	return t.In(eat).Format("20060102150405")
}

var eat = time.FixedZone("EAT", 3*60*60)

// Password is base64(shortcode + passkey + timestamp), as required by the STK push API.
func Password(shortcode, passkey, timestamp string) string {
	return base64.StdEncoding.EncodeToString([]byte(shortcode + passkey + timestamp))
}

// WholeShillings converts minor units to the whole-KES Amount Daraja accepts for STK push.
// Daraja rejects fractions, so callers must price in whole shillings; ok is false otherwise.
func WholeShillings(minor int64) (amount int64, ok bool) {
	return minor / 100, minor%100 == 0 && minor > 0
}
