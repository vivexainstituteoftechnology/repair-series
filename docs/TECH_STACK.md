# Technology Stack — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · All versions verified directly from each app's `package.json`.

---

## 1. Summary Matrix

| Layer | `website/` | `user-app1/` | `partner-app/` | `admin-panel/` | `chat-platform/` |
|---|---|---|---|---|---|
| **Framework** | Next.js `16.2.7` (SSR + API) | Next.js `16.2.7` (`output: "export"`) | Expo `^58` / React Native `0.88.1` | Vite `^8.0.4` (SPA) | Next.js `16.2.7` |
| **UI Library** | React `19.2.4` | React `19.2.4` | React `19.3.0` | React `19.2.0` | React `19.2.4` |
| **Language** | TypeScript `^5` | TypeScript `^5` | TypeScript `^5.8.0` | JavaScript (ES Modules) | TypeScript `^5` |
| **Styling** | Tailwind CSS `^4` + `tw-animate-css` `^1.4.0` + `shadcn` `^4.10.0` | Tailwind CSS `^4` + `tw-animate-css` `^1.4.0` + `shadcn` `^4.10.0` | React Native `StyleSheet` | Tailwind CSS `^4.2.2` | Tailwind CSS `^4` |
| **Icons** | `lucide-react` `^1.17.0` | `lucide-react` `^1.17.0` | `@expo/vector-icons` `^15.0.2` | `lucide-react` `^1.8.0` | `lucide-react` `^1.17.0` |
| **Routing** | Next.js App Router | Next.js App Router (static export) | React Navigation v7 (`native-stack` `^7.2.0`, `bottom-tabs` `^7.2.0`) | `react-router-dom` `^7.14.0` | Next.js App Router |
| **Firebase Client** | `firebase` `^12.14.0` | `firebase` `^12.14.0` | `firebase` `^11.0.0` | `firebase` `^12.12.0` | `firebase` `^12.14.0` |
| **Firebase Admin** | `firebase-admin` `^14.2.0` | — | — | — | `firebase-admin` `^14.2.0` |

---

## 2. Detailed Dependencies by Application

### A. Customer Website & API Hub (`website/package.json`)
- **Core UI & Forms:** `@base-ui/react` `^1.5.0`, `react-hook-form` `^7.77.0`, `@hookform/resolvers` `^5.4.0`, `zod` `^4.4.3`, `class-variance-authority` `^0.7.1`, `clsx` `^2.1.1`, `tailwind-merge` `^3.6.0`, `date-fns` `^4.4.0`.
- **Server & Media:** `firebase-admin` `^14.2.0`, `pdfkit` `^0.19.1` (PDF invoice generation), `qrcode` `^1.5.4`, `sharp` `^0.35.4` (image optimization), `form-data` `^4.0.6`.
- **Overrides:** `jose: 5.10.0` (compatibility with `firebase-admin`/`jwks-rsa`).
- **Testing & Tooling:** `tsx` `^4.23.13` (runs Node built-in `node:test` suites across TS files), `eslint` `^9`, `eslint-config-next` `16.2.7`, `@tailwindcss/postcss` `^4`, `@types/node` `^20`, `@types/pdfkit` `^0.17.6`.
- **Note on Next.js config:** `serverExternalPackages` lists `firebase-admin`, `jose`, `jwks-rsa`, `pdfkit`, `qrcode`, `form-data`, `sharp` so Vercel serverless bundles load them natively.

### B. Customer Mobile App (`user-app1/package.json`)
- Inherits UI/form stack from `website/` (no `firebase-admin`, `pdfkit`, `qrcode`, `sharp`, `form-data`, `tsx`).
- **Capacitor 7 native runtime & plugins:**
  - `@capacitor/core` `^7.0.0`, `@capacitor/cli` `^7.0.0`
  - `@capacitor/android` `^7.0.0`, `@capacitor/ios` `^7.0.0`
  - `@capacitor/app` `^7.0.0` (hardware back button, lifecycle)
  - `@capacitor/browser` `^7.0.0`
  - `@capacitor/geolocation` `^7.0.0` (GPS permissions & fix)
  - `@capacitor/haptics` `^7.0.0`
  - `@capacitor/keyboard` `^7.0.0`
  - `@capacitor/network` `^7.0.0` (online/offline detection)
  - `@capacitor/preferences` `^7.0.0` (native key-value storage for FCM token & push nav href)
  - `@capacitor/push-notifications` `^7.0.7` (FCM registration + foreground/tap events)
  - `@capacitor/splash-screen` `^7.0.0`
  - `@capacitor/status-bar` `^7.0.0`
  - `@capacitor-firebase/authentication` `^7.5.0` (native Phone OTP verification)

### C. Partner Mobile App (`partner-app/package.json`)
- **Expo SDK 58 modules:**
  - `expo` `^58`, `@expo/metro-config` `~58.0.0`
  - `expo-asset` `~58.0.21`, `expo-font` `~58.0.12`, `expo-status-bar` `~58.0.5`
  - `expo-image-picker` `~58.0.10` (mandatory live camera captures & KYC documents)
  - `expo-linear-gradient` `~58.0.4`
  - `expo-linking` `~58.0.17` (`tel:`, `maps://`, `google.navigation:`, `https://wa.me/`, chat SSO URL)
  - `expo-location` `~58.0.22` (500 m arrival verification + live travel tracking)
  - `expo-notifications` `~58.1.9` (channels `new-booking-v2`, `booking-updates`, custom sound `booking_alert.wav`)
- **Storage / UI:** `@react-native-async-storage/async-storage` `2.2.0`, `react-native-safe-area-context` `~5.11.1`, `react-native-screens` `~4.30.1`, `react-native-webview` `14.0.1`.
- **Tooling:** `@babel/core` `^7.25.2`, `@types/react` `~19.3.0`, `typescript` `^5.8.0`.
- **Known limitation:** Android Expo Go does not support remote push tokens on Expo SDK 53+; use an EAS development/preview build (`eas.json`) for real push notifications.

### D. Admin Panel (`admin-panel/package.json`)
- **UI & Visualization:** `recharts` `^3.8.1` (revenue/bookings charts), `sonner` `^2.0.7` (toasts), `clsx` `^2.1.1`, `tailwind-merge` `^3.0.2`, `date-fns` `^4.1.0`.
- **Utilities:** `papaparse` `^5.5.3` (CSV import/export for services & add-ons), `qrcode` `^1.5.4` (UPI/payment QR rendering).
- **Tooling:** `@vitejs/plugin-react` `^6.0.1`, `@tailwindcss/postcss` `^4.2.2`, `postcss` `^8.5.6`, `tailwindcss` `^4.2.2`.

### E. Chat Platform (`chat-platform/package.json`)
- Lean Next.js `16.2.7` + React `19.2.4` + Firebase `12.14.0` + Firebase Admin `14.2.0` + `clsx` + `tailwind-merge` + `lucide-react`.
- Includes separate `chat-platform/functions/` (Firebase Cloud Functions triggered on Firestore message create & conversation participant update).

---

## 3. Infrastructure & External Services Summary

| Service | Purpose | Integration Type |
|---|---|---|
| **Firebase Auth / Firestore / Cloud Messaging** | Identity, primary real-time DB, Web/Android/iOS push | Client + Admin SDK (main + isolated chat project) |
| **Cloudinary** | Service images, KYC docs, job start/complete/pause photos, invoice PDFs | Server REST upload (`website` & `chat-platform`) + client upload preset (`admin-panel`) |
| **Razorpay** | Booking online orders, partner UPI/QR links, wallet debt settlement, refunds, webhooks | Server HTTPS REST + HMAC-SHA256 verification |
| **Google Maps Platform** | Places Autocomplete, Geocoding, Distance Matrix (with Haversine fallback) | Server proxy (`/api/maps/*`) + client map picker |
| **Resend** | Invoice PDF emails & partner login email OTPs | Server HTTPS REST (`RESEND_API_KEY`) |
| **Expo Push Service** | Partner push delivery (`exp.host/--/api/v2/push/send`) | Server batch POST from `admin-notify.ts` / `push.ts` |
| **Vercel** | Hosting for `website/` (Next.js) + `admin-panel/` (Vite) + `chat-platform/` | `vercel.json` multi-service routing |
| **EAS (Expo)** | Partner Android APK/AAB and iOS builds | `partner-app/eas.json` |
