# Application Guide — Customer Mobile App (`user-app1/`)

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **Framework:** Next.js `16.2.7` static export (`output: "export"`) + Capacitor `7.0.0` · **App ID:** `com.repairseries.app`

---

## 1. Architecture & Relationship to `website/`

`user-app1/` is a **forked copy** of the `website/` frontend configured as a static export (`distDir: "out"`, `trailingSlash: true`, `images.unoptimized: true`) bundled inside Capacitor Android & iOS WebViews. It has **no API routes** of its own; every backend call targets `NEXT_PUBLIC_API_URL` (default `https://www.repairseries.in`).

### Exact SHA-256 Code Comparison (`src/`)
| Metric | Count |
|---|---:|
| `website/src` total files | 426 |
| `user-app1/src` total files | 324 |
| Identical across both (exact SHA-256 match) | **234** |
| Diverged (present in both, different contents) | **83** |
| Only in `website/src` (APIs, server libs, tests, SEO/PWA) | **109** |
| Only in `user-app1/src` (Capacitor shell + mobile auth/push + 3 renamed wall-panel clients) | **7** |

### The 7 Mobile-Only Files in `user-app1/src/`
1. `src/components/capacitor-provider.tsx` — Native lifecycle bridge, fetch patch, back button, push toast.
2. `src/components/mobile-auth-gate.tsx` — Mandatory auth wall on non-public routes.
3. `src/lib/capacitor-api.ts` — `resolveMobileApiUrl()` + `nativeSafeFetch()` (routes through `CapacitorHttp.request()` on native platforms to bypass WebView CORS).
4. `src/lib/notifications/push-client.ts` — Native FCM token registration & Android notification channel.
5. `src/app/wall-panel/[productId]/product-client.tsx` (equivalent to `wall-panel-product-client.tsx` in `website/`).
6. `src/app/wall-panel/bookings/[id]/booking-client.tsx`.
7. `src/app/wall-panel/category/[id]/category-client.tsx` (equivalent to `wall-panel-category-client.tsx` in `website/`).

---

## 2. Capacitor Configuration (`capacitor.config.ts`)
- **`appId`:** `com.repairseries.app` · **`appName`:** `RepairSeries` · **`webDir`:** `out`
- **`server.androidScheme`:** `https` · `cleartext`: only if `CAPACITOR_ALLOW_CLEARTEXT === "true"`
- **`server.allowNavigation`:** `www.repairseries.in`, `*.repairseries.in`, `identitytoolkit.googleapis.com`, `*.firebaseapp.com`, `*.googleapis.com`, `api.razorpay.com`, `checkout.razorpay.com`, `images.unsplash.com`, `res.cloudinary.com`
- **Plugins:**
  - `FirebaseAuthentication`: `skipNativeAuth: false`, `providers: ["phone"]`
  - `SplashScreen`: `launchShowDuration: 1800`, `launchAutoHide: true`, `backgroundColor: "#C45508"`
  - `StatusBar`: `style: "DARK"`, `backgroundColor: "#FFFFFF"`
  - `Keyboard`: `resize: "body"`, `resizeOnFullScreen: true`
  - `PushNotifications`: `presentationOptions: ["badge", "sound", "alert"]`

---

## 3. Native Lifecycle & Runtime Behaviors

| Feature | Implementation | Behavior |
|---|---|---|
| **Splash Screen** | `CapacitorProvider` + `SplashScreen` | Calls `SplashScreen.hide({ fadeOutDuration: 250 })` on mount; web animated splash (`rs-splash-finished`) pre-warms geolocation (~2.25s). |
| **Mandatory Auth Gate** | `mobile-auth-gate.tsx` (wraps `<main>` in `layout.tsx`) | Redirects unauthenticated users to `/auth`. Public allowlist: `/auth`, `/auth/forgot-password`, `/about`, `/privacy-policy`, `/terms`, `/refund`, `/delete-account`. |
| **Phone Auth Bridge** | `src/lib/firebase/auth-phone.ts` + `hooks/use-auth.ts` | Uses `@capacitor-firebase/authentication` native SMS OTP → calls `POST /api/auth/resolve-identity` (`issueCustomToken: true`) via `nativeSafeFetch` → signs into web Firebase Auth via `signInWithCustomToken`. Syncs on boot via `syncNativeSessionToWeb()`. |
| **API Transport** | `capacitor-api.ts` + `CapacitorProvider` | Monkey-patches global `window.fetch` for `/api/` and `repairseries.in/api/` requests; executes via `CapacitorHttp.request()` on native platforms to bypass CORS and checks `navigator.onLine`. Components like `BookingPauseApproval`, `BookingStartFallbackApproval`, and `BookingChatLauncher` call `nativeSafeFetch` explicitly. |
| **Hardware Back Button** | `CapacitorProvider` + `overlay-stack.ts` | Closes top open modal/overlay first (`useRegisterOverlay`); else calls `window.history.back()` (except on `/` or `/auth`); else calls `CapApp.exitApp()`. |
| **Push Notifications** | `src/lib/notifications/push-client.ts` | Creates Android channel `booking-updates` (importance 5). Saves FCM token to `customers/{uid}.fcmTokens` and Capacitor Preferences (`rs_device_fcm_token`). Foreground messages emit `window` event `rs-push-foreground` (rendered as toast banner); notification taps store/navigate `rs_pending_push_nav_href` → `/dashboard/bookings/...`. Unregisters on logout. |
| **GPS / Location** | `src/lib/location/device-gps.ts` | Uses `@capacitor/geolocation` (`checkPermissions`, `requestPermissions(["location"])`, high-accuracy fix) with browser fallback. |
| **Network Status** | `src/lib/network/online-check.ts` + `OfflineStatusBanner` | Combines `@capacitor/network` (`getStatus`, `networkStatusChange`) with `navigator.onLine`. |
| **Safe Areas** | `mobile-global-header.tsx`, modals, `dock.tsx` | Adds `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` padding. |
| **Local Cache** | `src/lib/cache/offline-cache.ts` | Same `rs_public_cache_v1` IndexedDB public allowlist pattern as `website/` (slightly diverged implementation size). |

---

## 4. Synchronizing Changes Safely Between `website/` and `user-app1/`

When modifying any customer-facing UI or shared helper:
1. **Never overwrite** `user-app1`'s 7 mobile-only files or `next.config.ts` / `capacitor.config.ts` / `layout.tsx` (`MobileAuthGate` wrapper!).
2. For components that call `/api/*`, keep `nativeSafeFetch(...)` in `user-app1/` (do not replace with bare `fetch(...)`).
3. For modals/drawers in `user-app1/`, preserve `useRegisterOverlay(isOpen, onClose)` so Android hardware back button dismisses them.
4. Keep pricing, slot generation, approval popups, `CartContext`, `FloatingCartBar`, and `ServiceDetailModal` strictly synchronized across both directories.
5. After changes, run `npx tsc --noEmit` and `npm run cap:build` inside `user-app1/` before testing on device.
