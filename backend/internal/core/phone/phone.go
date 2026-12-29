// Package phone normalises Kenyan mobile numbers to the 254XXXXXXXXX form Daraja and Africa's Talking expect.
package phone

import (
	"errors"
	"strings"
)

var ErrInvalid = errors.New("invalid Kenyan mobile number")

// Normalize accepts 07XXXXXXXX, 01XXXXXXXX, +2547XXXXXXXX, 2547XXXXXXXX and 7XXXXXXXX
// (spaces, dashes and brackets are ignored) and returns 254XXXXXXXXX.
func Normalize(raw string) (string, error) {
	var digits strings.Builder
	for _, r := range raw {
		switch {
		case r >= '0' && r <= '9':
			digits.WriteRune(r)
		case r == '+' || r == ' ' || r == '-' || r == '(' || r == ')':
		default:
			return "", ErrInvalid
		}
	}
	d := digits.String()
	switch {
	case strings.HasPrefix(d, "254"):
		d = d[3:]
	case strings.HasPrefix(d, "0"):
		d = d[1:]
	}
	// Remaining subscriber number: 9 digits starting with 7 (Safaricom/Airtel etc.) or 1.
	if len(d) != 9 || (d[0] != '7' && d[0] != '1') {
		return "", ErrInvalid
	}
	return "254" + d, nil
}
