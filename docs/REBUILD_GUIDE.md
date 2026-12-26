# AI Rebuild Guide — Repair Series From Scratch

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24  
> **Audience:** An AI coding agent or engineer tasked with rebuilding **Repair Series** from scratch with identical business logic, architecture, APIs, and security invariants (plus avoiding known pitfalls listed in [`BUGS_AND_ERRORS_REPORT.md`](./BUGS_AND_ERRORS_REPORT.md)).

---

## 1. Architecture Summary to Reproduce

Build **5 cleanly separated apps** backed by **2 isolated Firebase projects**:
1. **`website/` (Next.js 16 App Router)** — Public storefront + SEO + **central backend API server** (`73` route handlers).
2. **`user-app1/` (Capacitor 7 + Next.js static export)** — Mobile wrapper consuming `website/` APIs via `CapacitorHttp`. *(When rebuilding from scratch, share pure UI/domain code via a monorepo package instead of duplicating 317 files!)*
3. **`partner-app/` (Expo 58 + React Native 0.88)** — Technician field app (KYC, calendar, dispatch, camera proof, OTP + fallback, quotes, pause/resume, collection, wallet, cancel).
4. **`admin-panel/` (Vite 8 + React 19 SPA at `/admin`)** — Operations, RBAC, catalog, home/cleaning builder, finance, KYC, booking/cancellation/overdue tracking.
5. **`chat-platform/` (Isolated Next.js 16 + separate Firebase project + Cloud Functions)** — Authenticated via HMAC-SHA256 SSO from `website/src/app/api/chat/token`.

---

## 2. Step-by-Step Build Order

### Phase 1: Infrastructure & Shared Core
1. Create **two Firebase projects**: main (`repair-series`) and chat (`chat-platform`). Enable Auth (Phone + Email/Password), Firestore, and FCM.
2. Provision Cloudinary (2 accounts or separate folders), Razorpay (Orders, Payment Links, QR, Refunds, Webhooks), Google Maps (Places, Geocoding, Distance Matrix), and Resend.
3. Implement shared domain modules first (pure TypeScript, zero framework imports, covered by `node:test`):
   - **Paise math & v3 cart pricing:** 10% (1 item), 7% (2 items), 5% (≥3 items) per category; ₹99 visiting charge when `0 < serviceAmount < ₹100`; discount on `service + fee` (visiting excluded); GST disabled in v3; integer paise rounding.
   - **Finance versions (`v1`/`v2`/`v3`)** & `freezeBookingEconomics` (idempotent snapshot freeze on `Completed`).
   - **Scheduling & slot engine:** `Asia/Kolkata`, `startHour: 8`, `endHour: 20` (12 hourly indices `1..12`), rolling 15-min starts, service duration preserved, 30-min advance booking, 30-min travel buffer, partner window intersection, daily cap.
   - **Booking policy helpers:** 19-state lifecycle enum, 20-min pre-booking call gate, 48-hour active/paused hold blocker (ignores future scheduled bookings), partner cancellation rules (blocks completed/visit-only/cancelled/paid), customer 2h free cancel/reschedule policy.

### Phase 2: Database & Security Rules
4. Define Firestore collections exactly as documented in [FIRESTORE_SCHEMA.md](./database/FIRESTORE_SCHEMA.md).
5. Deploy **tightened** `firestore.rules` (do NOT repeat the permissive customer `bookings` update rule, open `busySlots` write, or partner `kyc/*` self-write from the legacy rules — route ALL operational/financial/approval writes through Admin SDK APIs!).

### Phase 3: Backend API Server (`website/src/app/api/**`)
6. Build `auth.ts` (`requireApiCaller`, dual-role `requirePartnerBookingAccess`, `requireAdminOrInternal`, `assertBookingAccess`, `assertActivePartnerAccount`).
7. Implement all 73 routes grouped by module per [API_REFERENCE.md](./backend/API_REFERENCE.md):
   - Partner auth (password + email OTP → custom token) & KYC submit/upload.
   - Assignment engine (`assignPartner`, `multiCategoryAssignment`, `assignmentQueue`, `assignment-response`, `partner-cancel` with reassignment).
   - Execution: `lifecycle`, `tracking`, `call-eligibility`, `server-time`, `send-start-otp`, `start-job` (500 m GPS + live photo + 48h hold + timing-safe OTP), **OTP fallback Option A** (`request` + customer `respond`) & **Option B** (admin hashed single-use code + `verify-code`).
   - Quotes & Pause: `propose-changes` (strict server category lock!), `respond-changes`, `close-visit-only` (0% commission — **require verified Razorpay proof for `ONLINE`!**), `partner-free-slots`, `pause-request`, `pause-response`, `resume-job`.
   - Completion & Finance: `completion-photos`, `collect-cash`, `confirm-payment`, `razorpay/{create-order,partner-collect,verify,webhook}`, `freeze-economics`, `invoices/{generate,file,resend-email}` (use Unicode font supporting `₹`!), `partners/{wallet,payout-request,settlements/submit,wallet/pay/*}`, `admin/{partners/verify-kyc,partners/payout,settlements/verify,bookings/refund,bookings/hold-exception,bookings/start-fallback-code,reviews/moderate}`.
   - Notifications: FCM + Expo Push + Web Push + inbox + `notificationDeliveries` dedupe + `bookingNotificationOutbox` retry worker.
   - Maps proxies, Reviews, Wall Panel (8 routes), Chat SSO (`/api/chat/token`).

### Phase 4: Client Apps
8. Build **Customer Website** (App Router SSR + SEO + global `FloatingCartBar` + `ServiceDetailModal` scroll reset + dynamic `homeSections` for Home & Cleaning + approval/pause/OTP-fallback banners).
9. Build **Customer App** wrapping the same UI via Capacitor 7 (`CapacitorHttp`, `MobileAuthGate`, native Phone Auth → custom token bridge, FCM push channel, hardware back button overlay stack).
10. Build **Partner App** (Expo/RN 0.88): 3 boot/KYC gates, 5 tabs + 12 stack screens, `useServerCallGate` (20-min gate across all call buttons + hide raw phone before unlock!), `StartJobPhotoModal` (reset state on close), `OtpInputModal` (`"OTP nahi mila?"`), category-locked `ServiceAndSparePartsModal`, grouped `Send New Quote` + `Slide to Close as Visit Only` on rejected quote, `CancelBookingModal`, `Pause/Resume`, `PaymentCollectionModal`, `Wallet/Settlements`.
11. Build **Admin Panel** (Vite 8 SPA at `/admin`): RBAC (`rbac.js` — avoid dead `/partner-wallets` conflict!), Bookings filters (`All`/`New`/`Assigned`/`InProgress`/`Paused`/`Overdue 48h+`/`Completed`/`Cancelled`), cancellation tracking, single-use fallback code generator, 24h hold exception button, KYC drawer, visual Home/Cleaning builders, Wall Panel Studio, finance/invoices/wallets/broadcasts.
12. Build **Chat Platform** microservice + Cloud Functions (`onMessageCreated`, `onConversationParticipantUpdated`), enforcing the **same 20-min call gate** inside `/api/conversations/[id]/call-target`!

---

## 3. Critical Business Rules & Pitfalls NOT to Get Wrong

1. **Integer paise everywhere** — never float rupees for commissions, splits, or wallets.
2. **Fee terminology everywhere** — always `"Platform & Convenience Fee"`.
3. **Never let customers spoof booking/payment/approval fields** in Firestore rules.
4. **Never credit partner wallet for `ONLINE` Visit-Only** without verified Razorpay payment/webhook.
5. **Never block partners from starting a job because of future scheduled bookings** — the 48-hour hold rule applies ONLY to active/started/paused unresolved jobs.
6. **Never start a job from last-4 phone digits alone** — always require customer app confirmation OR admin single-use hashed code.
7. **Always validate replacement services, variations, and spare parts against the trusted backend `categoryId`** — never trust client filtering.
8. **Always reset horizontal variation scroll position to 0** when opening or reopening any service modal.
9. **Mount ONE global `FloatingCartBar`** in the root layout (never per-page).
10. **Keep `website/` and `user-app1/` consistent** (or eliminate duplication with a shared package) and verify `tsc --noEmit` + `npm test` + `vite build` after every milestone.
