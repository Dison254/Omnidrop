# Electronics E-Commerce Platform (SparkDrop)
## Product Requirements, Architecture and Development Plan

**Project location:** Chuka, Kenya  
**Currency:** Kenyan Shillings (KES)  
**Business model:** Single-vendor electronics retailer  
**Platforms:** Android, iOS and Web  
**Document status:** Approved scope – connected across `backend/`, `next/`, and `android/`  
**Version:** 1.0

> **Workspace mapping**
> - `backend/` — Centralized Go + Gin + PostgreSQL (Supabase) modular monolith REST API (`/api/v1`)
> - `next/` — Next.js (TypeScript) customer storefront, admin dashboard, and rider web experience
> - `android/` — React Native + Expo mobile app (customer, rider, and admin ops experiences)
> - `web/` — Reserved / untouched

---

## 1. Product Overview

A multi-platform electronics e-commerce system enabling customers in Chuka, Kenya (and future towns) to purchase genuine electronic devices online and receive them at their preferred delivery locations.

The business owns and maintains its own inventory. Customers browse products, select product variations (SKU, price, stock), place orders, and pay via **M-Pesa (Safaricom Daraja STK Push)** or **Cash on Delivery (COD)**. Independent contracted riders handle deliveries with GPS tracking, OTP delivery verification, and COD recording.

Three primary experiences share **one centralized Go backend**:
1. **Customer application** (Web + Android/iOS)
2. **Admin dashboard** (Web + mobile ops overview)
3. **Rider application** (Android/iOS + Web view)

---

## 2. Core Functional Modules (PRD Scope)

| # | Module | Key Capabilities |
|---|---|---|
| 1 | Authentication & Users | Register, login, logout, refresh, password recovery, phone verification, addresses, RBAC (`customer`, `admin`, `rider`), rider approval |
| 2 | Product Catalogue | Categories/subcategories, brands, specs, images, discounts, publish/unpublish |
| 3 | Product Variations | Unique SKU, attributes, price, cost price, stock & reserved quantities, availability |
| 4 | Product Discovery | Search by name/brand, category/price/stock filters, sort (`newest`, `price_asc`, `price_desc`, `rating`, `popular`) |
| 5 | Cart & Wishlist | Persistent server-side cart, quantity validation, variation support, wishlist & move-to-cart |
| 6 | Checkout & Orders | Address selection, delivery fee quote, unique order number, idempotency key, cancellation |
| 7 | Payments | **M-Pesa STK Push** (verified via idempotent Daraja callback; never marked paid on initiation) & **Cash on Delivery** (rider-recorded collection) |
| 8 | Delivery Management | Town/zone-based free & paid delivery (Chuka free delivery default), hybrid rider recommendation & admin override |
| 9 | GPS Tracking | Active-delivery-only live GPS updates; stops on delivery completion |
| 10 | Delivery Verification | Time-limited HMAC-bound 6-digit OTP; locked after repeated wrong attempts; COD must be recorded before OTP completion |
| 11 | Returns & After-Sales | Returns, replacements, refunds, warranty claims, repair requests |
| 12 | Product Reviews | 1–5 star verified-purchase reviews with moderation |
| 13 | Promotions & Discounts | Percentage/fixed coupons, validity windows, minimums, usage limits |
| 14 | Customer Support | In-app support chat, phone, WhatsApp |
| 15 | Notifications | In-app, push (FCM), SMS (Africa's Talking) queued transactionally |
| 16 | Admin Analytics | Revenue, orders (pending/completed/cancelled), COGS, discounts, rider commissions, refunds, estimated profit, inventory value, low-stock variants |
| 17 | Rider Management | Onboarding, approval, availability, delivery zones, assignments, earnings & commission settlements |

---

## 3. Architecture & Technology Stack

```text
                CLIENT APPLICATIONS
     Android/iOS (Expo)      Web (Next.js)
            |                      |
            +----------+-----------+
                       |
                 HTTPS / REST
                   (/api/v1)
                       |
                  GO BACKEND
                    (Gin)
                       |
       +---------------+---------------+
       |               |               |
    Modules         Core Rules    Integrations
       |               |               |
       +---------------+---------------+
                       |
            PostgreSQL (Supabase)
```

- **Backend:** Go + Gin + pgx + Supabase Auth (JWKS verification) + PostgreSQL
- **Web (`next/`):** Next.js + React + TypeScript
- **Mobile (`android/`):** React Native + Expo SDK 58
- **External Integrations:** Safaricom Daraja (M-Pesa), Africa's Talking (SMS), Google Maps (GPS), Firebase Cloud Messaging (Push), Supabase (Auth, Postgres, Storage)

### Key Architectural & Security Invariants

1. **Money in integer minor units (KES cents):** KSh 35,000 = `3500000`. Never use floats. M-Pesa STK Push requires whole shillings.
2. **Server-side pricing:** Clients never decide prices, discounts, delivery fees, or totals.
3. **Transactional inventory:** `available = stock_quantity - reserved_quantity` enforced with conditional `UPDATE` inside PostgreSQL transactions.
4. **Verified payments:** An order is marked `paid` only after a verified, idempotent M-Pesa callback (success code, receipt present, amount >= stored amount). Unpaid M-Pesa reservations expire via background worker (`MPESA_RESERVATION_MINUTES`, default 15 min).
5. **Delivery integrity:** GPS accepted only for the rider's own `out_for_delivery` job. 6-digit OTP is HMAC-hashed and locked after 5 failed attempts. COD collection must be recorded before OTP completion.
6. **Audit & RBAC:** Role and status are resolved from `public.users` on every authenticated request. Sensitive admin actions write to `audit_logs`.

---

## 4. API Contract (`/api/v1`)

All responses use `{ "data": ... }` on success and `{ "error": { "code": "...", "message": "..." } }` on failure. Health endpoint: `GET /healthz`.

### Auth & Profile
- `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`
- `POST /auth/verify-phone`, `POST /auth/resend-code`, `POST /auth/forgot-password`
- `POST /auth/sync` (links Supabase JWT to `public.users`)
- `GET /me`, `PUT /me`
- `GET /addresses`, `POST /addresses`, `PUT /addresses/:id`, `DELETE /addresses/:id`

### Catalogue
- `GET /products` (`?q=&category=&brand=&min_price=&max_price=&in_stock=&sort=&page=&per_page=`)
- `GET /products/:id`, `GET /categories`, `GET /brands`

### Cart & Wishlist
- `GET /cart`, `POST /cart/items`, `PUT /cart/items/:id`, `DELETE /cart/items/:id`
- `GET /wishlist`, `POST /wishlist/items`, `DELETE /wishlist/items/:id`, `POST /wishlist/items/:id/move-to-cart`

### Orders & Payments
- `GET /delivery/quote?address_id=`
- `POST /orders` (supports `Idempotency-Key` header), `GET /orders`, `GET /orders/:id`, `POST /orders/:id/cancel`, `GET /orders/:id/tracking`
- `POST /payments/mpesa/stk-push`, `POST /payments/mpesa/callback/:secret`, `GET /payments/:id`

### Rider
- `POST /rider/register` (public)
- `GET /rider/me`, `PUT /rider/availability`, `POST /rider/documents`
- `GET /rider/deliveries`, `POST /rider/deliveries/:id/accept`, `POST /rider/deliveries/:id/reject`
- `POST /rider/deliveries/:id/dispatch`, `POST /rider/deliveries/:id/location`
- `POST /rider/deliveries/:id/cod`, `POST /rider/deliveries/:id/verify-otp`, `GET /rider/earnings`

### Notifications
- `GET /notifications`, `POST /notifications/:id/read`

### Admin (`/admin/...`)
- `GET /admin/users`, `POST /admin/users`
- `GET /admin/products`, `POST /admin/products`, `PUT /admin/products/:id`, `DELETE /admin/products/:id`
- `POST /admin/products/:id/variants`, `PUT /admin/variants/:id`, `POST /admin/variants/:id/stock`, `GET /admin/inventory/low-stock`
- `POST /admin/categories`, `POST /admin/brands`
- `GET /admin/orders`, `GET /admin/orders/:id`, `POST /admin/orders/:id/status`, `GET /admin/analytics/summary?days=30`
- `GET /admin/payments`, `POST /admin/payments/:id/reconcile`
- `GET /admin/deliveries`, `GET /admin/deliveries/:id/suggestions`, `POST /admin/deliveries/:id/assign`
- `GET /admin/riders`, `POST /admin/riders/:id/approval`, `PUT /admin/riders/:id`
- `GET /admin/delivery-zones`, `POST /admin/delivery-zones`, `PUT /admin/delivery-zones/:id`

---

## 5. Order Status Lifecycle

`pending_confirmation` → `confirmed` → `processing` → `ready_for_dispatch` → `rider_assigned` → `out_for_delivery` → `delivered` (or `cancelled` where eligible).

---

## 6. Project Connections

| Project | Config Variable | Default Dev URL |
|---|---|---|
| `backend/` | `PORT`, `ALLOWED_ORIGINS` | `http://localhost:8080/api/v1` (allows `:3000`, `:8081`, `:19006`) |
| `next/` | `NEXT_PUBLIC_API_URL` | `http://localhost:8080/api/v1` (via `lib/api.ts`) |
| `android/` | `EXPO_PUBLIC_API_URL` | `http://10.0.2.2:8080/api/v1` (Android emulator) / `http://localhost:8080/api/v1` (iOS/Web) |

---

## 7. Defaults for Open Questions

| Question | Current Default |
|---|---|
| Launch town | Chuka, Kenya (free delivery zone) |
| Currency | Kenyan Shillings (`KES`, integer cents) |
| M-Pesa reservation expiry | 15 minutes |
| COD maximum order | KSh 100,000 |
| COD reservation expiry | 48 hours |
| Delivery OTP lifetime | 4 hours from dispatch (max 5 wrong attempts) |
| Refunds | Recorded in `refunds`, processed manually |
| Rider commission | Flat `commission_per_delivery` per rider |

---

## 8. Implementation Priorities & Roadmap Gaps

**Implemented in `backend/`:** Auth (Supabase JWT + local profile), users & addresses, products/categories/brands/variants + `/products/search`, transactional inventory & expiry worker, persistent cart & wishlist, orders & idempotency, M-Pesa STK Push & verified callback, COD recording, deliveries & OTP, rider management, delivery zones, in-app/SMS notifications worker, analytics summary, audit logs, **reviews & moderation (`modules/reviews`), after-sales returns/refunds/warranties (`modules/returns`), coupons CRUD & validation (`modules/coupons`), and in-app support chat (`modules/support`)**.

**Connected in `next/` & `android/`:** Typed/shared API clients (`next/lib/api.ts`, `android/src/api.js`) covering all implemented routes, KES money formatters, auth login/register using `{ identifier, password }`, default Customer launch, automatic role-based routing (`admin`/`rider`/`customer`), live `/healthz` detection, and graceful offline/demo fallback.

**Optional external integrations (require keys/packages to install):** FCM push notifications, Google Maps UI / live GPS maps (`react-native-maps` / `expo-location`), Supabase Storage image uploads (`@supabase/supabase-js` or presigned upload endpoint), and WebSocket/Realtime streaming.
