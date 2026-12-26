# System Architecture — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **See also:** [PROJECT_STRUCTURE.md](./PROJECT_STRUCTURE.md), [backend/API_REFERENCE.md](./backend/API_REFERENCE.md)

## 1. High-Level Topology

```mermaid
flowchart TB
  subgraph Clients["Client Applications"]
    WEB["website/<br/>Next.js 16 (SSR + Public Storefront)"]
    APP["user-app1/<br/>Next.js Static Export + Capacitor 7"]
    PARTNER["partner-app/<br/>Expo 58 + React Native 0.88"]
    ADMIN["admin-panel/<br/>Vite 8 + React 19 SPA (/admin)"]
  end

  subgraph Backend["Backend Layer"]
    API["website/src/app/api/**<br/>73 Route Handlers + 9 Sibling Handlers"]
    CHAT["chat-platform/<br/>Isolated Next.js 16 Microservice + Cloud Functions"]
  end

  subgraph Data["Firebase Projects"]
    FS["Main Firebase Project (repair-series)<br/>Auth + Firestore + FCM"]
    CFS["Chat Firebase Project<br/>Auth + Firestore + FCM"]
  end

  subgraph External["External Services"]
    RZP["Razorpay<br/>Orders / Payment Links / QR / Webhooks / Refunds"]
    CLD["Cloudinary<br/>Images & Invoice PDFs"]
    CLDC["Chat Cloudinary<br/>Voice / Chat Images"]
    GMAPS["Google Maps APIs<br/>Places / Geocoding / Distance Matrix"]
    EXPO["Expo Push Service<br/>Partner Mobile Alerts"]
    RESEND["Resend<br/>Invoice & OTP Emails"]
  end

  WEB --> API
  APP -->|"CapacitorHttp / nativeSafeFetch"| API
  PARTNER -->|"Bearer ID Token"| API
  ADMIN -->|"Bearer ID Token"| API

  WEB <-->|"Client SDK"| FS
  APP <-->|"Client SDK"| FS
  PARTNER <-->|"Client SDK"| FS
  ADMIN <-->|"Client SDK"| FS
  API <-->|"Admin SDK"| FS

  WEB -->|"Iframe + SSO"| CHAT
  APP -->|"Iframe + SSO"| CHAT
  PARTNER -->|"External URL + SSO"| CHAT
  ADMIN -->|"Iframe + SSO"| CHAT
  API -->|"POST /api/conversations/sync-booking<br/>(X-Chat-Signature)"| CHAT
  CHAT <-->|"Chat Admin SDK"| CFS

  API --> RZP
  RZP -->|"Webhook POST"| API
  API --> CLD
  CHAT --> CLDC
  API --> GMAPS
  API --> EXPO
  API --> RESEND
```

---

## 2. Deployment Routing (`vercel.json`)

The root [vercel.json](file:///D:/repair-series/vercel.json) defines a Vercel multi-service deployment combining `website/` and `admin-panel/`:
- `/admin` and `/admin/(.*)` → routed to `admin-panel` (Vite SPA service), bound with env `WEBSITE_URL` pointing to `website`.
- `/(.*)` → routed to `website` (Next.js App Router service).
- `chat-platform/` is deployed **independently** (own Vercel project + Firebase project + Cloud Functions).
- `user-app1/` is built as a static export (`out/`) and packaged via Capacitor into native Android/iOS apps.
- `partner-app/` is built and distributed via Expo Application Services (EAS) using `partner-app/eas.json` (`preview` APK / `production` AAB).

---

## 3. Communication Patterns

| Flow | Protocol / Mechanism | Auth Method |
|---|---|---|
| Real-time UI updates (bookings, slots, notifications, banners, sections) | Firestore `onSnapshot` listeners directly from clients | Firebase Client Auth + `firestore.rules` |
| State-changing partner, payment, OTP, invoice, KYC, cancel operations | HTTPS JSON / multipart to `website/src/app/api/**` | `Authorization: Bearer <Firebase ID Token>` |
| Server-to-server cron / outbox / health probe | HTTPS to `/api/notifications/process-outbox`, `/api/health/firebase-admin` | `NOTIFY_INTERNAL_SECRET` / `NOTIFY_SECRET` / `CRON_SECRET` |
| Customer mobile (`user-app1`) → API | `nativeSafeFetch()` using `CapacitorHttp.request()` on native platforms to bypass WebView CORS | `Authorization: Bearer <Firebase ID Token>` |
| Partner media uploads | Native `XMLHttpRequest` `multipart/form-data` (`partner-app/src/services/apiClient.ts`) to `/api/partners/upload-media` (JSON `dataUrl` fallback on web) | `Authorization: Bearer <Firebase ID Token>` |
| Razorpay webhook → API | `POST /api/payments/razorpay/webhook` | `x-razorpay-signature` HMAC-SHA256 |
| Main platform → `chat-platform` | SSO assertion (`base64url(payload).base64url(hmac)`) minted by `/api/chat/token`; booking assignment sync via `X-Chat-Signature` | `CHAT_INTEGRATION_SECRET` |

---

## 4. Core Domain Subsystems

1. **Booking & Lifecycle Engine** (`website/src/lib/booking/lifecycle.ts`, `holdPolicy.ts`, `callEligibility.ts`, `cancellationReasons.ts`, `completeBookingPipeline.ts`): Governs state transitions across 19 lifecycle states, 48-hour active hold blocking, 20-minute call window gating, and partner cancellation/reassignment.
2. **Slot & Availability Engine** (`website/src/lib/booking/scheduling.ts`, `slots.ts`, `slot-allocation.ts`, `technician-slots.ts`, `server/assignment/busySlots.ts`): Computes rolling 15-minute slots inside 8:00 AM–8:00 PM IST working hours with 30-minute advance booking and 30-minute travel buffer.
3. **Partner Assignment Engine** (`website/src/lib/server/assignment/assignPartner.ts`, `multiCategoryAssignment.ts`, `assignmentQueue.ts`): Category/service-type matching, KYC/suspension filtering, working-hour intersection, daily booking cap, distance ranking, atomic Firestore transactions on `busySlots`, and background queue processing.
4. **Approval & Quote Engine** (`propose-changes`, `respond-changes`, `close-visit-only`, `pause-request`, `pause-response`, `resume-job`): Server-authoritative pricing & category validation for replacements, add-ons, spare parts, visit-only closures (0% commission), and paused return visits.
5. **Financial & Invoice Engine** (`website/src/lib/pricing/*`, `website/src/lib/server/finance/*`, `website/src/lib/invoice/server/*`): Integer-paise math across v1/v2/v3, frozen completion snapshots, double-entry-style `walletLedger`, cash settlement verification, Razorpay reconciliation, and single-page commercial PDF invoices stored on Cloudinary and emailed via Resend.
6. **Notification Engine** (`website/src/lib/notifications/*`): Unified FCM + Expo Push + Web Push + Firestore in-app inbox + Admin bell + retry outbox (`bookingNotificationOutbox`) + deduplication ledger (`notificationDeliveries`).

---

## 5. Dual-Project Isolation & Privacy Boundaries

- **Main Firebase Project (`repair-series`)** stores operational data: customers, technicians, bookings, catalog, wallets, invoices, notifications.
- **Chat Firebase Project** stores only `conversations`, `messages`, `presence`, `chatUsers`, `pushTokens`, `privateContacts`, `rateLimits`, and `auditLogs`. Raw customer/partner phone numbers live in `privateContacts` (client-read denied) and are served only via authenticated server API `call-target`.
- **Note:** Currently, `chat-platform`'s `call-target` API does **not** enforce the 20-minute pre-booking calling gate implemented in the main platform. Logged as a High severity finding in [`BUGS_AND_ERRORS_REPORT.md`](./BUGS_AND_ERRORS_REPORT.md).
