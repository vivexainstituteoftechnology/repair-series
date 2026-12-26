# Notification & Communication System — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **Primary Files:** `website/src/lib/notifications/{send,admin-notify,push,web-push,copy,outbox,outbox-policy}.ts`, `user-app1/src/lib/notifications/push-client.ts`, `partner-app/src/services/notificationService.ts`

---

## 1. Delivery Channels

| Channel | Target Users | Mechanism |
|---|---|---|
| **FCM Multicast (`firebase-admin`)** | Customers (Web/Android/iOS), Partners (Android/iOS), Admins (Web) | `sendEachForMulticast` in chunks of 400 tokens; prunes invalid `UNREGISTERED` / `INVALID` tokens automatically |
| **Expo Push Service** | Partners (`ExponentPushToken[...]`) | Batched POST (100/chunk) to `https://exp.host/--/api/v2/push/send` |
| **In-App Firestore Inbox** | All 3 roles | `customers/{uid}/notifications`, `technicians/{uid}/notifications`, `adminNotifications` |
| **Admin Audio & Browser Alerts** | Admin Panel (`AppContext.jsx`) | Real-time Firestore listener plays chime (`alertSounds.js`, deduped via `soundDedupe.js`) |
| **Resend Email** | Customers & Partners | Invoice PDF emails & partner login OTP emails |
| **Chat Push (`chat-platform`)** | Booking/support participants | Firebase Cloud Function `onMessageCreated` sends FCM multicast (skips Expo tokens) |

---

## 2. Token Registration & Channels

- **API:** `POST /api/notifications/register-token` writes tokens via `arrayUnion` onto `customers/{uid}`, `technicians/{uid}`, or `adminUsers/{uid}` (`fcmTokens`, `expoPushTokens`).
- **Partner Android Channels (`partner-app/src/services/notificationService.ts`):**
  - `new-booking-v2` — Importance MAX, custom sound `booking_alert.wav`, `bypassDnd: true`, lockscreen PUBLIC (45s alert deduplication).
  - `booking-updates` — Importance HIGH.
- **Customer Android Channel (`user-app1/src/lib/notifications/push-client.ts`):**
  - `booking-updates` — Importance 5. Foreground messages emit `window` event `rs-push-foreground`; tap navigates via `rs_pending_push_nav_href`.
- **Expo Go Limitation:** Remote push tokens are unavailable on Android Expo Go (SDK 53+); EAS dev/preview builds are required.

---

## 3. Supported Event Types (`ALLOWED_EVENTS` + `notifyAdmins` / `notifyUser`)

- **Booking:** `created`, `assigned`, `partner_assigned`, `accepted`, `rejected`, `arriving`, `started`, `otp_ready`, `completed`, `cancelled`, `partner_cancelled_booking`, `rescheduled`, `booking_overdue_hold_48h`.
- **Approvals / Quotes / Pause:** `add_on_approval_needed`, `extras_added`, `add_on_approved`, `add_on_rejected`, `job_pause_requested`, `job_pause_approved`, `job_pause_rejected`, `job_resumed`, `start_job_fallback_request`.
- **Payments / Invoices / Wallet:** `payment_request`, `payment_received`, `invoice_generated`, `refund_processed`, `payout_requested`, `settlement_submitted`, `settlement_verified`, `settlement_rejected`.
- **Partner KYC:** `kyc_submitted`, `kyc_approved`, `kyc_rejected`, `partner_approved`, `partner_rejected`, `profile_updated`.
- **Broadcast:** `broadcast` (via `POST /api/notifications/broadcast` to `customers`, `partners`, or `all`).

---

## 4. Deduplication & Outbox Retries

- **Deduplication (`notificationDeliveries/{dedupeKey}`):** Atomic `create()` claim prevents duplicate sends (repeatable events `payment_request` and `system` allow resend after 30 min).
- **Outbox Fallback (`bookingNotificationOutbox`):** If `/api/notifications/send` fails with 5xx, the event is queued and retried in batches of 25 by `GET/POST /api/notifications/process-outbox` (admin/internal auth).
