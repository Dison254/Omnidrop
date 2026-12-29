# VoltCart (React Native / Expo)

Mobile app built from the VoltCart designs: **Customer**, **Rider** and **Admin Ops** experiences, each in the dark theme (plus a light theme toggle).

## Run it

Requirements: **Node 22.13+** (Node 24.3+ or 26+ also work; odd versions like 23/25 are not supported) and the latest **Expo Go** from your app store (it must support **SDK 58**), or an Android/iOS simulator.

```bash
npm install
npx expo install --fix   # one-time: pins expo-linear-gradient, react-native-svg and @expo/vector-icons to the exact SDK 58 versions
npx expo start
```

Scan the QR code with Expo Go (Android) or the Camera app (iOS). Press `a` / `i` for an emulator, `w` for web. `npm run doctor` checks for dependency mismatches.

### Dependency versions (Expo SDK 58)

| Package | Version |
| --- | --- |
| expo | ~58.0.14 |
| react / react-dom | 19.3.0 |
| react-native | 0.88.0 |
| react-native-screens | ~4.30.0 |
| react-native-safe-area-context | ~5.10.1 |
| expo-status-bar | ~58.0.3 |
| react-native-web | ~0.21.0 |
| @react-navigation/* | ^7 (React Navigation 8 is still pre-release and needs a dev build) |
| expo-linear-gradient, react-native-svg, @expo/vector-icons | `latest` until you run `npx expo install --fix` |

## What's inside

- **Role picker** on launch - choose Customer, Rider or Admin. "Sign Out" (or "Switch role" in admin) returns here.
- **Customer**: Home, Categories (search + filter chips), Product Detail (storage options change the price), Cart & Checkout (qty steppers, Pay places an order), Orders & Tracking (tap the tracker to advance the delivery), Account.
- **Rider**: Dispatch (live expiry countdown, accept / decline), Active Delivery (route map, package checklist, mark arrived), Earnings (weekly bars, cash out), Profile.
- **Admin**: Operations overview with KPIs, live order queue with filters and Assign action, active riders, low-stock alerts. Sidebar on tablets / wide screens, chip navigation on phones.
- **Theme**: tap the sun / moon button in the top-left of any customer screen to switch dark / light.

## Notes

- Product photos load from Unsplash URLs (`src/data.js`). If an image fails to load, a placeholder icon is shown. Swap in your own images there.
- State is in-memory (`src/store.js`); there is no backend. Replace the mock data in `src/data.js` with your API.
- Structure: `src/theme.js` (palettes), `src/store.js` (app state), `src/components/ui.js` (shared UI), `src/screens/*`, `src/navigation/index.js`.
