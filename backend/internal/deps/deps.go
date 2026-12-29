// Package deps is the dependency bundle handed to every module.
package deps

import (
	"log/slog"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/sparkdrop/backend/internal/config"
	"github.com/sparkdrop/backend/internal/integrations/mpesa"
	"github.com/sparkdrop/backend/internal/integrations/supabase"
)

type Deps struct {
	DB       *pgxpool.Pool
	Cfg      *config.Config
	Log      *slog.Logger
	Mpesa    *mpesa.Client
	Supabase *supabase.Client
	Verifier *supabase.Verifier
}
