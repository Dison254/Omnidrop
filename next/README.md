# VoltCart Web (Next.js)

Web frontend for VoltCart built with **Next.js 16 (App Router) + React 19 + TypeScript**. It runs entirely on **dummy data**, with no backend calls, so you can wire it to your own API later.

Three experiences, each with a dark and light theme:

| Area | Routes |
| --- | --- |
| Role picker | `/` |
| Customer storefront | `/customer`, `/customer/deals`, `/customer/product/[id]`, `/customer/cart`, `/customer/orders`, `/customer/account` |
| Rider app (phone-sized) | `/rider/dispatch`, `/rider/active`, `/rider/earnings`, `/rider/profile` |
| Admin ops dashboard | `/admin`, `/admin/orders`, `/admin/inventory`, `/admin/riders`, `/admin/analytics` |

## Run it

Requirements: **Node 20.9+**.

```bash
npm install
npm run dev        # http://localhost:3000
```

Production: `npm run build && npm run start`.

## What works (all in-memory)

- **Customer:** search, category pills, deals page, product page (storage option changes the price), cart with quantity steppers, Pay creates an order, order tracker (tap "Simulate delivery progress"), light/dark toggle. A bottom tab bar appears on phones.
- **Rider:** incoming dispatch with a 42-second countdown (Accept / Decline), active delivery with a route map and package checklist, Mark Arrived adds earnings, Cash Out, online/offline toggle.
- **Admin:** KPI cards, live order queue with filters and search, Assign and New Dispatch, riders, low-stock alerts, inventory, and a revenue chart.
- The three roles share one state, so checking out as a customer creates a Pending order in admin and a new dispatch for the rider. State resets on page refresh.

## Project structure

```
app/
  layout.tsx            root layout, theme script (no flash), providers
  providers.tsx         wraps the app in the shared store
  page.tsx              role picker
  customer/ rider/ admin/   one layout + pages per role
components/             shells (Customer/Rider/Admin), product cards, admin panels, icons
lib/data.ts             DUMMY DATA (products, riders, stock, ...)
lib/store.tsx           shared state + actions (cart, orders, dispatch, admin)
app/globals.css         all styling (CSS variables for the two themes)
```

## Connecting your backend

1. Replace the seed data in `lib/data.ts` / `initialDB()` in `lib/store.tsx` with data from your API.
2. Each action in `lib/store.tsx` (`addToCart`, `checkout`, `acceptDrop`, `arrive`, `assignOrder`, ...) is where a `fetch` call belongs. The pages only call these functions, so they won't need to change.
3. Product photos are plain Unsplash URLs in `lib/data.ts`. If a photo fails to load, the card just shows an empty placeholder.
