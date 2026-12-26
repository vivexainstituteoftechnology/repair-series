# Complete Backend API Reference — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24  
> **Scope:** **73 `route.ts` files + 9 sibling `handler.ts` files** under `website/src/app/api/**`, plus **12 routes** in `chat-platform/src/app/api/**`.  
> Most `website` routes also export `OPTIONS` returning `apiOptions(req)` for CORS preflight.

---

## Table of Contents
1. [Admin Routes (7)](#1-admin-routes-7)
2. [Auth, Health, Chat & Utility Routes (4)](#2-auth-health-chat--utility-routes-4)
3. [Booking Lifecycle & Operations Routes (25)](#3-booking-lifecycle--operations-routes-25)
4. [Checkout, Invoices & Maps Routes (7)](#4-checkout-invoices--maps-routes-7)
5. [Notification Routes (5)](#5-notification-routes-5)
6. [Partner Routes (12)](#6-partner-routes-12)
7. [Payment / Razorpay Routes (4)](#7-payment--razorpay-routes-4)
8. [Reviews Route (1)](#8-reviews-route-1)
9. [Wall Panel Routes (8)](#9-wall-panel-routes-8)
10. [Chat Platform Microservice Routes (12)](#10-chat-platform-microservice-routes-12)

---

## 1. Admin Routes (7)

| Method | Endpoint | Purpose | Auth / Role | Request Params | Response Fields | Firestore R/W | Side Effects / Guards |
|---|---|---|---|---|---|---|---|
| `POST` | `/api/admin/bookings/hold-exception` | Grants 1–168h extension for 48h active hold policy | `requireApiCaller` + `requireAdminOrInternal` | `bookingId`, `extendHours` (24 default), `reason` | `ok`, `bookingId`, `holdPolicyExceptionUntil` | R/W `bookings/{id}` | — |
| `POST` | `/api/admin/bookings/refund` | Processes Razorpay refund & marks booking refunded | `requireApiCaller` (`admin`/`internal`) | `bookingId`, `reason`, `amount` | `ok`, `refundId`, `amount`, `status` | R/W `bookings/{id}` | Razorpay Refund API, `notifyUser` (`refund_processed`); rejects duplicate `PROCESSED` |
| `POST` | `/api/admin/bookings/start-fallback-code` | Generates 6-digit single-use 15m start code (SHA-256 hash stored) | `requireApiCaller` + `requireAdminOrInternal` | `bookingId` | `ok`, `bookingId`, `code`, `expiresAt`, `singleUse` | R/W `bookings/{id}`; W `startFallbackLogs` | Audit log; overwrites prior code |
| `POST` | `/api/admin/partners/payout` | Posts admin partner payout (UPI/BANK/CASH) | `requireApiCaller` + `assertAdminPanelCaller` | `partnerId`, `amountRupees`/`amountPaise`, `paymentMethod`, `transactionReference`, `notes`, `idempotencyKey` | `ok`, `partnerId`, `balancePaise`, `balanceRupees`, `posted` | Wallet/ledger/payout docs | `idempotencyKey` |
| `POST` | `/api/admin/partners/verify-kyc` | Applies KYC decision (`approve`/`reject`/`request_correction`/`suspend`/`reactivate`) | `requireApiCaller` + `assertAdminPanelCaller` | `partnerId`, `decision`, `remarks`, `documentStatus`, `services`, `categoryIds`, `categoryId`, `assignedServiceCategories` | `success`, `partnerId`, `decision`, `status`, `timestamp`, `message` | R/W `technicians/{id}` | `sendBookingNotification` (`kyc_approved`/`partner_approved`/`kyc_rejected`); `arrayUnion` auditLog |
| `POST` | `/api/admin/reviews/moderate` | Publishes or hides a review & updates service rating | `requireApiCaller` (`superAdmin`/`serviceManager`/`bookingManager`/`admin`) | `reviewId`, `status` (`published`/`hidden`) | `ok`, `reviewId`, `status`, `message` | R/W `reviews/{id}`; updates `services/{id}` | `recalculateServiceRating` |
| `POST` | `/api/admin/settlements/verify` | Verifies/rejects cash settlement remittance proof atomically | `requireApiCaller` + `assertAdminPanelCaller` | `submissionId`, `approve`, `rejectionReason` | `ok`, `verified`/`alreadyVerified`/`rejected` | `settlementSubmissions`, `cashSettlements`, `partnerWallets`, `walletLedger`, `paymentEvents` | `runTransaction` + `paymentEvents/settlement_clear:{submissionId}` + `notifyUser` |

---

## 2. Auth, Health, Chat & Utility Routes (4)

| Method | Endpoint | Purpose | Auth / Role | Request Params | Response Fields | Firestore / Side Effects |
|---|---|---|---|---|---|---|
| `POST` | `/api/auth/resolve-identity` | Resolves/merges phone-auth Firebase ID token identity | Bearer ID token (API-key fallback) | `role`, `displayName`, `issueCustomToken` | `ok`, `...result` (or `uid`, `created: false`, `noPartnerRecord`) | May mint custom token via `resolvePhoneIdentity` |
| `GET`/`POST` | `/api/chat/token` | Mints 300s HMAC-SHA256 SSO assertion for `chat-platform` | `requireApiCaller` (+ booking access if `bookingId`) | `bookingId` (optional) | `configured`, `chatOrigin`, `assertion`, `role`, `expiresInSec` | R `customers`, `technicians`, `adminUsers`, `bookings` |
| `GET` | `/api/health/firebase-admin` | Ops diagnostics & Admin Firestore probe | `tryInternalAuth` (401 otherwise) | — | `ok`, `diagnostics`, `firestoreProbe`, `vercelEnv` | Probe read; never exposes secrets |
| `GET` | `/api/server-time` | Returns authoritative UTC ms + IST timezone | Public | — | `ok`, `nowMs`, `iso`, `timezone` | Used by Partner App 20-min call gate |

---

## 3. Booking Lifecycle & Operations Routes (25)

*(Sibling `handler.ts` exists for `assign`, `assignment-response`, `freeze-economics`, `process-queue`.)*

| Method | Endpoint | Purpose | Auth / Role | Key Params | Key Guards / Side Effects |
|---|---|---|---|---|---|
| `POST` | `/api/bookings/assign` | Assigns partner (`nearest`/`specific`/`unassign`) | `requireApiCaller` | `bookingId`, `mode`, `technicianId`, `dateStr`, `slotIndex`, `startMin`, `endMin`, `durationMinutes`, `excludeTechnicianIds` | Atomic tx on `busySlots`, `notifyAdmins`, `syncChatBookingAssignment` |
| `POST` | `/api/bookings/assignment-response` | Accept / decline / timeout offer | `requirePartnerBookingAccess` | `bookingId`, `action` | `runTransaction` accept; decline/timeout releases slots & auto-reassigns |
| `GET` | `/api/bookings/call-eligibility` | Server-computed 20-min call gate | `requirePartnerBookingAccess` / admin | query: `bookingId` | Returns `eligible`, `unlockAtMs`, `unlockAtLabel`, `reason` |
| `POST` | `/api/bookings/close-visit-only` | Closes rejected-quote booking as `Visit Only` (0% commission) | `assertActivePartnerAccount` + `requirePartnerBookingAccess` | `bookingId`, `paymentMethod` (`CASH`/`ONLINE`), `notes` | `runTransaction`, idempotent `paymentEvents/visit_only:{id}`. **Bug: `ONLINE` credits wallet without Razorpay verification!** |
| `POST` | `/api/bookings/collect-cash` | Records cash collection & finalizes if photos present | `assertActivePartnerAccount` + `requirePartnerBookingAccess` | `bookingId` | Idempotency `cash:{bookingId}:{uid}`; blocks `VISIT_ONLY`/pending/rejected quote |
| `POST` | `/api/bookings/completion-photos` | Stores 1–8 completion photo URLs; completes if paid | `assertActivePartnerAccount` + `requirePartnerBookingAccess` | `bookingId`, `photoUrls[]`, `notes` | Blocks pending/rejected quote. **Bug: swallows `applyVerifiedPayment` errors!** |
| `POST` | `/api/bookings/confirm-payment` | Confirms `rs_app` Razorpay completion payment & freezes booking | `customer`/`admin`/`internal` | `bookingId`, `razorpayOrderId`, `razorpayPaymentId`, `razorpaySignature` | Requires completion photo, blocks pending/rejected/`VISIT_ONLY`, freezes economics, generates invoice |
| `POST` | `/api/bookings/freeze-economics` | Idempotently freezes `Completed` booking economics | `assertBookingAccess` | `bookingId` | `runTransaction` |
| `POST` | `/api/bookings/lifecycle` | Updates to `PARTNER_ON_THE_WAY` or `PARTNER_ARRIVED` | `assertActivePartnerAccount` + `requirePartnerBookingAccess` | `bookingId`, `lifecycleStatus` | Sends `arriving` notification on `PARTNER_ON_THE_WAY` |
| `POST` | `/api/bookings/partner-cancel` | Partner cancels with reason; reassigns pre-start bookings | `assertActivePartnerAccount` + `requirePartnerBookingAccess` | `bookingId`, `reason` (enum), `details` | Blocks completed/visit-only/cancelled/paid; prevents duplicate via `cancelledPartnerIds`; writes `bookingCancellations`; releases slots; auto-reassigns; notifies customer + admin |
| `GET` | `/api/bookings/partner-free-slots` | Returns free rolling 15-min slots for partner on date | `requireApiCaller` | query: `date`, `bookingId`, `partnerId`, `durationMinutes` | Working hours, advance window, buffer, daily cap |
| `POST` | `/api/bookings/pause-request` | Requests pause w/ photo evidence & return slot | `assertActivePartnerAccount` + `requirePartnerBookingAccess` | `bookingId`, `reason`, `damagedPartImageUrl`, `expectedReturnDate`, `expectedReturnStartMin/EndMin/SlotIndex` | Validates slot free (409); notifies customer + admin |
| `POST` | `/api/bookings/pause-response` | Customer/admin approves or rejects pause | `callerOwnsBooking` / admin | `bookingId`, `decision`, `rejectionReason` | `runTransaction` reserves return `busySlots` on approve |
| `GET` | `/api/bookings/payment-status` | Reconciles pending Razorpay payment against Razorpay API | `assertBookingAccess` | query: `bookingId` | Calls `fetchRazorpayCapturedPayment`; idempotency `rzp:{id}` |
| `GET`/`POST` | `/api/bookings/process-queue` | Processes pending partner assignment queue | `requireApiCaller` | `bookingId`, `limit` (1–25) | Delegates to `processPartnerAssignmentQueue` |
| `POST` | `/api/bookings/propose-changes` | Partner proposes replacement / add-ons / spare parts (or skip) | `assertActivePartnerAccount` + `requirePartnerBookingAccess` | `bookingId`, `skip`, `replacementService`, `proposedAdditionalServices[]`, `proposedSpareParts[]`, `notes` | Strict category check (`403 CATEGORY_MISMATCH`), authoritative catalog prices, notifies customer + admin. **Bug: `skip: true` resets status even on pending/rejected quote.** |
| `POST` | `/api/bookings/rate` | Submits/updates verified review for completed booking | `requireApiCaller` + owner check | `bookingId`, `rating`, `review` | `runTransaction`; recomputes service & technician rating |
| `POST` | `/api/bookings/respond-changes` | Customer/admin approves/rejects quote | `callerOwnsBooking` / admin | `bookingId`, `decision`, `rejectionReason` | `runTransaction`; recomputes finance on approve; archives to `changeRequestHistory` |
| `POST` | `/api/bookings/resume-job` | Resumes paused job with fresh photo evidence | `assertActivePartnerAccount` + `requirePartnerBookingAccess` | `bookingId`, `resumePartImageUrl`, `notes` | `runTransaction`; notifies customer |
| `POST` | `/api/bookings/send-start-otp` | Generates 4-digit start OTP (15m TTL, 30s cooldown) | `assertActivePartnerAccount` + `requirePartnerBookingAccess` | `bookingId`, `partnerLat`, `partnerLng` | 500 m GPS radius check; notifies customer (`otp_ready`) |
| `POST` | `/api/bookings/start-fallback/request` | Option A: validates last-4 phone digits & asks customer to confirm | `assertActivePartnerAccount` + `requirePartnerBookingAccess` | `bookingId`, `lastFourDigits`, `partnerLat`, `partnerLng`, `startPhotoUrl` | Rate limit 10/10m; 5 max attempts; `timingSafeEqual`; 48h hold check; photo + GPS; logs `startFallbackLogs` |
| `POST` | `/api/bookings/start-fallback/respond` | Customer approves/denies Option A request (starts job on approve) | `callerOwnsBooking` / admin | `bookingId`, `decision` (`approve`/`deny`) | `runTransaction`; expiry check; logs `startFallbackLogs` |
| `POST` | `/api/bookings/start-fallback/verify-code` | Option B: verifies admin 6-digit single-use code hash & starts job | `assertActivePartnerAccount` + `requirePartnerBookingAccess` | `bookingId`, `code`, `partnerLat`, `partnerLng`, `startPhotoUrl` | Rate limit 10/10m; 5 max attempts; SHA-256 `timingSafeEqual`; single-use tx; 48h hold + photo + GPS |
| `POST` | `/api/bookings/start-job` | Verifies 4-digit OTP & starts job | `assertActivePartnerAccount` + `requirePartnerBookingAccess` | `bookingId`, `otp`, `partnerLat`, `partnerLng`, `startPhotoUrl` | 5 max attempts; 15m TTL; 500 m GPS; photo required; 48h hold block (`409`); `runTransaction` |
| `GET`/`POST` | `/api/bookings/tracking` | `GET`: live partner GPS + ETA; `POST`: partner updates location | `GET`: `assertBookingAccess`; `POST`: active partner | `bookingId`, `lat`, `lng`, `accuracyMeters`, `heading`, `speed`, `active` | Writes `bookingTracking/{id}` + `technicians/{id}`; Google Distance Matrix w/ Haversine fallback |

---

## 4. Checkout, Invoices & Maps Routes (7)

| Method | Endpoint | Purpose | Auth | Key Params | Notes |
|---|---|---|---|---|---|
| `POST` | `/api/checkout/calculate` | Diagnostic server-side v3 cart & coupon quote | `requireApiCaller` (blocks `internal`) | `items[]`, `couponCode`, etc. | Uses caller's raw Bearer token to read catalog |
| `GET` | `/api/invoices/file` | Serves/redirects/proxies Cloudinary PDF invoice | `requireInvoiceCaller` + `assertBookingAccess` | `bookingId`, `format=json`, `proxy=1` | 302 redirect, JSON URL, or streamed PDF |
| `POST` | `/api/invoices/generate` | Generates PDF on Cloudinary + optionally emails | `requireInvoiceCaller` + `assertBookingAccess` | `bookingId`, `force` (admin), `sendEmail` | Reuses existing Cloudinary PDF unless `force` |
| `POST` | `/api/invoices/resend-email` | Admin resends invoice email via Resend | `requireInvoiceCaller` (`admin`) | `bookingId`, `invoiceId` | Skips if `emailStatus === "sent"` |
| `GET` | `/api/maps/autocomplete` | Google Places Autocomplete (India) w/ Geocoding fallback | Public | `q` (min 2 chars) | Rate limit 60/60s |
| `GET` | `/api/maps/distance` | Distance Matrix w/ 1.3× Haversine fallback @ 25 km/h | Public | `originLat/Lng`, `destLat/Lng` | Rate limit 60/60s; cached rounded to 3 decimals |
| `GET`/`POST` | `/api/maps/geocode` | Place Details / Geocoding lookup | Public | `placeId`, `address`/`q`, `lat`/`lng` | Rate limit 60/60s |

---

## 5. Notification Routes (5)

| Method | Endpoint | Purpose | Auth | Notes |
|---|---|---|---|---|
| `POST` | `/api/notifications/admin-event` | Emits deduplicated admin alert from booking participant | `assertBookingAccess` | `dedupeKey: admin_${bookingId}_${eventType}` |
| `POST` | `/api/notifications/broadcast` | Admin broadcast to `customers`/`partners`/`all` | `assertAdminPanelCaller` | Calls `executeBroadcast` |
| `GET`/`POST` | `/api/notifications/process-outbox` | Retries up to 25 failed outbox notifications | `requireAdminOrInternal` | Drain queue |
| `POST` | `/api/notifications/register-token` | Registers FCM/Expo token for customer/partner/admin | `requireApiCaller` (+ role/doc check) | `arrayUnion` token merge |
| `POST` | `/api/notifications/send` | Sends booking/direct notification; enqueues on 5xx | `assertBookingAccess` / `requireAdminOrInternal` | Deduplicated via `notificationDeliveries` |

---

## 6. Partner Routes (12)

| Method | Endpoint | Purpose | Auth | Rate Limit / Key Notes |
|---|---|---|---|---|
| `POST` | `/api/partners/auth/login` | Phone/email + password login → custom token | Public | 10 / 10m |
| `POST` | `/api/partners/auth/send-otp` | Sends login OTP to partner's email | Public | 6 / 10m |
| `POST` | `/api/partners/auth/verify-otp` | Verifies email OTP → custom token | Public | 12 / 10m |
| `POST` | `/api/partners/calendar/slots` | Toggle single slot or mark ≤14 break days | Self/Admin (`assertActivePartnerAccount`) | Protects past & booked slots; batch write |
| `POST` | `/api/partners/kyc/submit` | Saves KYC draft or submits for admin review | Self/Admin (non-suspended) | Syncs `kyc/bankDetails` & `kyc/aadhaar` |
| `POST` | `/api/partners/payout-request` | Creates payout request vs available positive balance | `assertActivePartnerAccount` | No Firestore tx (read-then-write race noted) |
| `POST` | `/api/partners/settlements/submit` | Uploads cash settlement proof for admin verification | `requireApiCaller` | Notifies admins |
| `POST` | `/api/partners/upload-media` | Multipart or base64 image upload → optimize → Cloudinary | `requireApiCaller` + `authorizeUpload` | Kinds: `kyc`, `profile-partner`, `booking-*`, `settlement-proof` |
| `GET` | `/api/partners/wallet` | Wallet balance, ledger, settlements, payouts, 6m series | `requireApiCaller` | query `limit` (10–100) |
| `GET` | `/api/partners/wallet/pay/checkout` | Launch payload for hosted wallet debt Razorpay page | Token (`?token=`) | 20m TTL |
| `POST` | `/api/partners/wallet/pay/create-order` | Creates Razorpay order to pay negative wallet balance | `requireApiCaller` | Requires `balancePaise < 0` |
| `POST` | `/api/partners/wallet/pay/verify` | Verifies wallet settlement signature & credits wallet | `requireApiCaller` (owner) | Idempotency `partner_wallet_pay:{paymentId}` |

---

## 7. Payment / Razorpay Routes (4)

| Method | Endpoint | Purpose | Auth | Key Notes |
|---|---|---|---|---|
| `POST` | `/api/payments/razorpay/create-order` | Creates/reuses Razorpay order for booking | `assertBookingAccess` | Reuses matching order within ₹0.01 |
| `POST` | `/api/payments/razorpay/partner-collect` | Generates Razorpay QR (fallback: link) or UPI link | `assertActivePartnerAccount` + `requirePartnerBookingAccess` | **Bug: does not block pending/rejected quote, `VISIT_ONLY`, or paused bookings!** |
| `POST` | `/api/payments/razorpay/verify` | Verifies payment signature & finalizes booking | `assertBookingAccess` | Idempotency `rzp:{paymentId}` |
| `POST` | `/api/payments/razorpay/webhook` | Handles `payment.captured`, `payment_link.paid`, `qr_code.credited` | HMAC `x-razorpay-signature` | Booking & partner wallet settlements |

---

## 8. Reviews Route (1)

- `GET /api/reviews?serviceId=...` or `?bookingId=...` (Public) — returns published reviews or single booking review.
- `POST /api/reviews` (`requireApiCaller`, owner check) — upserts verified review for completed booking inside `runTransaction` and recalculates service + technician ratings.

---

## 9. Wall Panel Routes (8)

- `POST /api/wall-panel/bookings/create` (`requireApiCaller`)
- `POST /api/wall-panel/admin/assign` (`assertWallPanelManager`)
- `POST /api/wall-panel/customer/quotation-response` (`assertCustomerOwnsWallPanelBooking`)
- `POST /api/wall-panel/employee/arrived` (`assertAssignedWallPanelEmployee` — 30m OTP)
- `POST /api/wall-panel/employee/verify-consultation-otp` (`assertAssignedWallPanelEmployee`)
- `POST /api/wall-panel/employee/submit-quotation` (`assertAssignedWallPanelEmployee`)
- `POST /api/wall-panel/employee/mark-delivered` (`assertAssignedWallPanelEmployee` — 30m OTP)
- `POST /api/wall-panel/employee/verify-delivery-otp` (`assertAssignedWallPanelEmployee`)

---

## 10. Chat Platform Microservice Routes (12, `chat-platform/src/app/api/**`)

`auth/session`, `conversations`, `conversations/sync-booking` (`X-Chat-Signature`), `conversations/[id]`, `conversations/[id]/call-target` *(missing 20-min gate!)*, `conversations/[id]/messages`, `conversations/[id]/presence`, `conversations/[id]/read`, `health`, `push/register`, `support/assign`, `uploads/cloudinary`.
