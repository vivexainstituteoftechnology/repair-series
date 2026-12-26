# Maintenance Guide — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24

## 1. Keeping `website/` and `user-app1/` Synchronized
Because `user-app1/src/` is a duplicated fork of `website/src/` (234 identical files, 83 diverged), follow this rule on every change:
- After editing shared customer UI (`cart/`, `services/`, `home/`, `components/booking-*.tsx`, `lib/booking/`, `lib/pricing/`), diff and mirror the change to `user-app1/` **while preserving** `nativeSafeFetch`, `useRegisterOverlay`, and Capacitor plugins.
- Run `npx tsc --noEmit` in **both** repos.
- Long-term recommendation: extract shared UI + pure domain libs (`pricing`, `booking`, `catalog`) into a shared workspace package (`packages/shared`).

## 2. Safe Financial & Historical Booking Changes
- **Never** rewrite or remove `financeFormulaVersion` `v1` or `v2` calculators while historical bookings exist.
- Always compute monetary amounts in **integer paise** (`1 INR = 100 paise`).
- Never mutate `bookings` with `economicsSnapshotAt != null` without an explicit admin audit trail.
- Keep `paymentEvents/{idempotencyKey}` writes inside `db.runTransaction(...)`.

## 3. Repository Quirks & Operations Playbooks
- **Nested Git Repo:** `D:\repair-series\website\.git` is separate from root `D:\repair-series\.git`. Verify both when branching/pushing.
- **Live Scheduling Window:** Check Firestore `settings/scheduling.workingHours.endHour` whenever changing default working hours (`20` = 8 PM IST).
- **Stuck Notifications:** Call `POST /api/notifications/process-outbox` with `NOTIFY_INTERNAL_SECRET` to drain `bookingNotificationOutbox`.
- **Overdue 48h+ Bookings:** Resolve via completion, permitted cancellation, or Admin Panel `Grant 24h Hold Exception` (`/api/admin/bookings/hold-exception`).
- **Stuck Partner Wallet / Razorpay Payment:** Open Booking Details in Admin Panel → trigger `GET /api/bookings/payment-status?bookingId=...` to force Razorpay API reconciliation.
