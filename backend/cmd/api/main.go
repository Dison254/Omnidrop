package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/joho/godotenv"
	"github.com/sparkdrop/backend/internal/config"
	"github.com/sparkdrop/backend/internal/database"
	"github.com/sparkdrop/backend/internal/deps"
	"github.com/sparkdrop/backend/internal/integrations/mpesa"
	"github.com/sparkdrop/backend/internal/integrations/sms"
	"github.com/sparkdrop/backend/internal/integrations/supabase"
	"github.com/sparkdrop/backend/internal/modules/inventory"
	"github.com/sparkdrop/backend/internal/modules/notifications"
	"github.com/sparkdrop/backend/internal/router"
)

func main() {
	log := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{
		ReplaceAttr: func(_ []string, a slog.Attr) slog.Attr {
			if a.Key == slog.TimeKey {
				return slog.String(slog.TimeKey, a.Value.Time().Format("15:04:05"))
			}
			return a
		},
	}))
	if err := godotenv.Load(); err != nil {
		log.Warn("no .env file loaded; using system environment variables", "err", err)
	}
	cfg, err := config.Load()
	if err != nil {
		log.Error("config", "err", err)
		os.Exit(1)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := database.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Error("database", "err", err)
		os.Exit(1)
	}
	defer pool.Close()

	callbackURL := ""
	if cfg.MpesaCallbackBase != "" {
		callbackURL = cfg.MpesaCallbackBase + "/api/v1/payments/mpesa/callback/" + cfg.MpesaCallbackSecret
	}
	d := &deps.Deps{
		DB: pool, Cfg: cfg, Log: log,
		Mpesa: mpesa.New(mpesa.Options{Env: cfg.MpesaEnv, ConsumerKey: cfg.MpesaConsumerKey, ConsumerSecret: cfg.MpesaConsumerSecret,
			Shortcode: cfg.MpesaShortcode, Passkey: cfg.MpesaPasskey, CallbackURL: callbackURL}),
		Supabase: supabase.NewClient(cfg.SupabaseURL, cfg.SupabasePublishableKey, cfg.SupabaseSecretKey),
		Verifier: supabase.NewVerifier(supabase.VerifierOptions{
			SupabaseURL: cfg.SupabaseURL,
			JWKSURL:     cfg.SupabaseJWKSURL,
			JWTSecret:   cfg.SupabaseJWTSecret,
		}),
	}
	smsClient := sms.New(cfg.ATUsername, cfg.ATAPIKey, cfg.ATSenderID)

	go notifications.RunWorker(ctx, d, smsClient)
	go expiryWorker(ctx, d)

	srv := &http.Server{
		Addr: ":" + cfg.Port, Handler: router.New(d),
		ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 30 * time.Second, WriteTimeout: 60 * time.Second, IdleTimeout: 120 * time.Second,
	}
	go func() {
		log.Info("listening", "addr", srv.Addr, "env", cfg.Env)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Error("server", "err", err)
			stop()
		}
	}()

	<-ctx.Done()
	shutdown, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdown)
}

// expiryWorker releases stock held by unpaid orders whose payment window has passed.
func expiryWorker(ctx context.Context, d *deps.Deps) {
	t := time.NewTicker(time.Minute)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			var ids []string
			err := database.InTx(ctx, d.DB, func(tx pgx.Tx) (err error) {
				ids, err = inventory.ExpireStale(ctx, tx)
				return
			})
			if err != nil {
				d.Log.Error("expiry worker", "err", err)
			} else if len(ids) > 0 {
				d.Log.Info("expired unpaid orders", "count", len(ids))
			}
		}
	}
}
