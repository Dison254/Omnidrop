package password

import "testing"

func TestHashVerify(t *testing.T) {
	h, err := Hash("correct horse battery")
	if err != nil {
		t.Fatal(err)
	}
	if !Verify("correct horse battery", h) {
		t.Error("correct password rejected")
	}
	if Verify("wrong password", h) {
		t.Error("wrong password accepted")
	}
	h2, _ := Hash("correct horse battery")
	if h == h2 {
		t.Error("salt must make hashes differ")
	}
	if _, err := Hash("short"); err != ErrTooShort {
		t.Errorf("short password: %v", err)
	}
	for _, bad := range []string{"", "x", "a$b$c$d", "pbkdf2-sha256$0$AA$AA"} {
		if Verify("anything", bad) {
			t.Errorf("garbage hash %q verified", bad)
		}
	}
}
