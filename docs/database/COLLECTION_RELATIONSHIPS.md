# Collection Relationships & Data Flow — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **See also:** [FIRESTORE_SCHEMA.md](./FIRESTORE_SCHEMA.md)

## 1. Entity-Relationship Diagram (Main Firebase Project)

```mermaid
erDiagram
  CUSTOMERS ||--o{ BOOKINGS : places
  TECHNICIANS ||--o{ BOOKINGS : assigned_to
  TECHNICIANS ||--o{ BUSY_SLOTS : locks
  TECHNICIANS ||--|| PARTNER_WALLETS : owns
  TECHNICIANS ||--o{ PAYOUT_REQUESTS : submits
  TECHNICIANS ||--o{ SETTLEMENT_SUBMISSIONS : uploads
  TECHNICIANS ||--o{ CASH_SETTLEMENTS : owes_daily

  CATEGORIES ||--o{ SERVICES : groups
  CATEGORIES ||--o{ ADDITIONAL_SERVICES : scopes
  SERVICES ||--o{ VARIATIONS : defines

  BOOKINGS ||--o| BOOKING_TRACKING : live_gps
  BOOKINGS ||--o| INVOICES : generates
  BOOKINGS ||--o| REVIEWS : rated_by
  BOOKINGS ||--o{ BOOKING_CANCELLATIONS : audited_by
  BOOKINGS ||--o{ START_FALLBACK_LOGS : logs_fallback
  BOOKINGS ||--o{ WALLET_LEDGER : settles_via
  BOOKINGS ||--o{ PAYMENT_EVENTS : guarded_by
  BOOKINGS ||--o| PARTNER_ASSIGNMENT_QUEUE : queued_in

  WALL_PANEL_EMPLOYEES ||--o{ WALL_PANEL_BOOKINGS : handles
  CUSTOMERS ||--o{ WALL_PANEL_BOOKINGS : books
```

---

## 2. Critical Denormalized Fields

Because Firestore lacks SQL joins, Repair Series intentionally denormalizes fields onto `bookings/{bookingId}` and `bookingCancellations/{docId}`:

- **Service metadata:** `serviceName`, `categoryId`, `serviceTypeId`, `serviceCategoryId`, `variationId`, `variationName` / `serviceVariationTitle`, `serviceImage`, `variationImage` are copied from `services` / `variations` at booking time (and updated on approved `replacementService`).
- **Customer & Partner snapshot:** `customerName`, `customerPhone`, `technicianName`, `technicianPhone` are stored directly on `bookings`.
- **Financial snapshot:** `financeSnapshot`, `approvalPriceSnapshot`, `originalBookingAmount`, `platformFeePercent`, `platformFeeAmount`, `convenienceFee`, `visitingCharge`, `partnerEarning`, `companyCommission`, and `economicsSnapshotAt` freeze historical pricing so later catalog/settings edits never mutate historical reports or invoices.
- **Cancellation history:** `cancelledPartnerIds[]` (for Firestore rule read access & duplicate-cancel prevention) and `cancellationHistory[]` live on `bookings`, while a parallel document is created in `bookingCancellations` so partners retain read-only history even after `technicianId` is reassigned to someone else.

---

## 3. Referential & Cross-Project Links

| Source | Target | Link Key | Notes |
|---|---|---|---|
| `bookings.technicianId` | `technicians/{id}.busySlots/{date}_{slot}` | `bookingId` inside `bookedWindows[]` & `bookingId` field | Atomic lock/release in `assignPartner.ts`, `partner-cancel`, `pause-response`. |
| `bookings.id` | `chat-platform` `conversations/{convId}` | `bookingId` synced by `syncChatBookingAssignment()` | Cross-project link via HMAC-signed HTTP call; reassigned partners move to `revokedPartnerIds[]`. |
| `bookings.id` | `walletLedger/{key}`, `paymentEvents/{key}` | Deterministic ID (`visit_only:{id}`, `rzp:{payId}`, `cash:{id}:{uid}`) | Guarantees idempotency across retries and webhooks. |
| `reviews.bookingId` | `services/{id}` & `technicians/{id}` | Aggregated `rating`, `reviewCount`, `ratingDistribution` | Recomputed via `recalculateServiceRating` / `recalculateTechnicianRating` on create/moderate. |
| `bookings.categoryId` | `services.categoryId`, `additionalServices.categoryId` | Trusted category enforcement | Used by `propose-changes` API & `ServiceAndSparePartsModal` to prevent cross-category substitutions. |
