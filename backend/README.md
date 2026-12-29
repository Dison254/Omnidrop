# SparkDrop backend

Go + Gin + PostgreSQL modular monolith for the Chuka electronics store. Go owns orders, payments,
inventory and delivery rules; clients never decide prices, stock or payment status.

## Status: written, not yet compiled

This code was written in an offline environment. The pure business logic in `internal/core/*`
(pricing, order and payment state machines, OTP, stock model, JWT, password hashing, phone and
M-Pesa helpers) has **passing unit tests**. Everything that needs Gin or pgx (`internal/modules`,
`router`, `cmd/api`) has been formatted and syntax-checked only. **It has never been compiled or run against
a database.** Expect a few compile errors and SQL mistakes on first build; fix them by running:

```bash
go mod tidy            # downloads gin and pgx, writes go.sum
go vet ./... && go test ./...
```

## Run locally with Supabase

1. Copy `.env.example` to `.env` (never commit `.env` or real keys in `.env.example`).
2. Fill in your Supabase values from Project Settings:
   - `DATABASE_URL`: Supabase Postgres connection string (include `sslmode=require`). Transaction Pooler (port `6543`) is supported automatically — `pgx` switches to simple protocol when port `6543` or `pgbouncer=true` is used.
   - `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWKS_URL`.
   - `SUPABASE_JWT_SECRET` (optional, only if your project still issues legacy `HS256` tokens).
   - `OTP_SECRET`: random 32+ char secret (used for delivery OTPs and SMS verification codes).
3. Run the SQL migrations in order (`migrations/000001_init.up.sql`, then `migrations/000002_supabase_auth.up.sql`) using the **Supabase Dashboard SQL Editor**, the Supabase CLI, or `golang-migrate`.
4. Start the API:

```bash
go test ./...
go run ./cmd/api
```

API at http://localhost:8080/api/v1, health at `/healthz`.

Create the first admin (there is deliberately no public admin signup):

```sql
UPDATE users SET role = 'admin', phone_verified_at = now() WHERE phone = '2547XXXXXXXX';
```

### Auth flow (Supabase)

- Clients can either use the backend endpoints (`/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/forgot-password`), which delegate identity & sessions to Supabase Auth, **or** sign in directly with `@supabase/supabase-js` and call `POST /api/v1/auth/sync` once with their Supabase access token to create/link their `public.users` profile.
- Every authenticated request verifies the Supabase JWT via JWKS (`ES256`/`RS256`, or optional `HS256` fallback) and resolves the canonical `users.id`, `role`, and `status` from `public.users` (`WHERE auth_id = <sub>`).
- Keep your database tables protected (enable RLS if clients ever access Supabase directly) — the Go backend remains the source of truth for orders, payments, inventory, and deliveries.

## Money

All amounts are integer minor units (KES cents): KSh 35,000 = `3500000`. M-Pesa STK push needs
whole shillings, so totals with cents are refused for M-Pesa.

## Rules enforced in code

- Totals are computed server-side from database prices (`core/pricing`); the cart is read from the DB.
- Stock is reserved with a conditional `UPDATE ... WHERE stock - reserved >= qty` inside the order
  transaction, so concurrent checkouts cannot oversell. Delivery commits the sale.
- An order is `paid` only from a callback that passes `paymentstate.Verify` (success code, receipt present,
  amount >= our stored amount). Callbacks are idempotent via a unique event id.
- Unpaid M-Pesa orders lose their reservation after `MPESA_RESERVATION_MINUTES` (background worker).
- Delivery OTP: 6 digits, stored as HMAC bound to the delivery, expires, locks after 5 wrong tries.
  COD cash must be recorded before the OTP can complete a delivery.
- Rider GPS is accepted only for the rider's own `out_for_delivery` delivery; customers see it only for their own order.

## Decisions I made on open questions (change as needed)

| Question | Default used |
|---|---|
| M-Pesa reservation expiry | 15 min |
| COD limit | KSh 100,000 per order |
| COD reservation | 48 h |
| OTP lifetime | 4 h from dispatch |
| Refunds | recorded in `refunds`, processed manually |
| Rider commission | flat `commission_per_delivery` per rider |

## Known gaps

- Reviews, after-sales/warranty claims, coupons admin CRUD, support chat, push (FCM), live-location
  websockets, Google Maps and image upload endpoints are **not implemented yet**. Tables exist for all of them.
- Rider auto-assignment: the system ranks and suggests riders; an admin confirms (`/admin/deliveries/:id/suggestions`, `/assign`).
- Rate limiting is in-memory (single instance). Callback secret in the URL is a stopgap: also restrict the route to Safaricom IPs at your proxy.
- M-Pesa STK Query does not return a receipt, so reconciling a missed callback needs the receipt number from the M-Pesa statement.
- No frontend yet (web or mobile).
