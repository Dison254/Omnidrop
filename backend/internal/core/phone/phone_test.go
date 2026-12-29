package phone

import "testing"

func TestNormalize(t *testing.T) {
	good := map[string]string{
		"0712345678":       "254712345678",
		"+254712345678":    "254712345678",
		"254712345678":     "254712345678",
		"712345678":        "254712345678",
		"0112345678":       "254112345678",
		"0712 345-678":     "254712345678",
		"(+254) 712345678": "254712345678",
	}
	for in, want := range good {
		got, err := Normalize(in)
		if err != nil || got != want {
			t.Errorf("Normalize(%q) = %q, %v; want %q", in, got, err, want)
		}
	}
	for _, in := range []string{"", "071234567", "07123456789", "0212345678", "abc", "+25471234567x", "254"} {
		if got, err := Normalize(in); err == nil {
			t.Errorf("Normalize(%q) = %q; want error", in, got)
		}
	}
}
