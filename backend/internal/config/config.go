package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
)

type Config struct {
	Env         string // development | production
	Port        string
	DatabaseURL string
	OTPSecret   []byte

	SupabaseURL            string
	SupabasePublishableKey string
	SupabaseSecretKey      string
	SupabaseJWKSURL        string
	SupabaseJWTSecret      []byte // optional fallback for legacy HS256 Supabase tokens

	AllowedOrigins []string

	MpesaEnv            string // sandbox | production
	MpesaConsumerKey    string
	MpesaConsumerSecret string
	MpesaShortcode      string
	MpesaPasskey        string
	MpesaCallbackBase   string // public https base URL of this API, e.g. https://api.example.com
	MpesaCallbackSecret string // path secret; Daraja callbacks are unsigned

	ATUsername string
	ATAPIKey   string
	ATSenderID string

	MpesaReservationMinutes int
	CODReservationHours     int
	CODMaxOrderMinor        int64
	OTPTTLMinutes           int
}

func Load() (*Config, error) {

	c := &Config{
		Env:                     get("APP_ENV", "development"),
		Port:                    get("PORT", "8080"),
		DatabaseURL:             os.Getenv("DATABASE_URL"),
		OTPSecret:               []byte(os.Getenv("OTP_SECRET")),
		SupabaseURL:             strings.TrimRight(os.Getenv("SUPABASE_URL"), "/"),
		SupabasePublishableKey:  firstNonEmpty(os.Getenv("SUPABASE_PUBLISHABLE_KEY"), os.Getenv("SUPABASE_ANON_KEY")),
		SupabaseSecretKey:       firstNonEmpty(os.Getenv("SUPABASE_SECRET_KEY"), os.Getenv("SUPABASE_SERVICE_ROLE_KEY")),
		SupabaseJWKSURL:         os.Getenv("SUPABASE_JWKS_URL"),
		SupabaseJWTSecret:       []byte(os.Getenv("SUPABASE_JWT_SECRET")),
		AllowedOrigins:          splitCSV(get("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000,http://localhost:8081,http://127.0.0.1:8081,http://localhost:19006,http://127.0.0.1:19006")),
		MpesaEnv:                get("MPESA_ENV", "sandbox"),
		MpesaConsumerKey:        os.Getenv("MPESA_CONSUMER_KEY"),
		MpesaConsumerSecret:     os.Getenv("MPESA_CONSUMER_SECRET"),
		MpesaShortcode:          os.Getenv("MPESA_SHORTCODE"),
		MpesaPasskey:            os.Getenv("MPESA_PASSKEY"),
		MpesaCallbackBase:       strings.TrimRight(os.Getenv("MPESA_CALLBACK_BASE_URL"), "/"),
		MpesaCallbackSecret:     os.Getenv("MPESA_CALLBACK_SECRET"),
		ATUsername:              os.Getenv("AT_USERNAME"),
		ATAPIKey:                os.Getenv("AT_API_KEY"),
		ATSenderID:              os.Getenv("AT_SENDER_ID"),
		MpesaReservationMinutes: getInt("MPESA_RESERVATION_MINUTES", 15),
		CODReservationHours:     getInt("COD_RESERVATION_HOURS", 48),
		CODMaxOrderMinor:        int64(getInt("COD_MAX_ORDER_KES", 100000)) * 100,
		OTPTTLMinutes:           getInt("OTP_TTL_MINUTES", 240),
	}
	if c.DatabaseURL == "" {
		return nil, fmt.Errorf("DATABASE_URL is required")
	}
	if c.SupabaseURL == "" {
		return nil, fmt.Errorf("SUPABASE_URL is required")
	}
	if c.SupabaseJWKSURL == "" {
		c.SupabaseJWKSURL = c.SupabaseURL + "/auth/v1/.well-known/jwks.json"
	}
	if len(c.OTPSecret) < 32 {
		return nil, fmt.Errorf("OTP_SECRET must be at least 32 characters")
	}
	if c.Env == "production" {
		if c.SupabasePublishableKey == "" || c.SupabaseSecretKey == "" {
			return nil, fmt.Errorf("SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY are required in production")
		}
		if c.MpesaCallbackSecret == "" || c.MpesaCallbackBase == "" {
			return nil, fmt.Errorf("MPESA_CALLBACK_BASE_URL and MPESA_CALLBACK_SECRET are required in production")
		}
	}
	return c, nil
}

func (c *Config) IsProd() bool { return c.Env == "production" }

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if v != "" {
			return v
		}
	}
	return ""
}

func get(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func getInt(k string, def int) int {
	if v := os.Getenv(k); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return def
}

func splitCSV(s string) []string {
	var out []string
	for _, p := range strings.Split(s, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}
