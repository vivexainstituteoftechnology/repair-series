# Booking Engine & Complete Lifecycle — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **Primary Files:** [lifecycle.ts](file:///D:/repair-series/website/src/lib/booking/lifecycle.ts), [holdPolicy.ts](file:///D:/repair-series/website/src/lib/booking/holdPolicy.ts), [callEligibility.ts](file:///D:/repair-series/website/src/lib/booking/callEligibility.ts), [cancellationReasons.ts](file:///D:/repair-series/website/src/lib/booking/cancellationReasons.ts)

---

## 1. Dual Status System

Repair Series tracks **two parallel fields** on every booking:
1. **Legacy `status` (UI/query compatibility):** `New`, `Pending`, `Assigned`, `InProgress`, `Started`, `Paused`, `Completed`, `Visit Only`, `Cancelled`.
2. **Granular `lifecycleStatus` (19 states):** `BOOKING_CREATED`, `FINDING_PARTNER`, `PARTNER_ASSIGNED`, `PARTNER_ACCEPTED`, `PARTNER_ON_THE_WAY`, `PARTNER_ARRIVED`, `JOB_STARTED`, `DIAGNOSIS`, `ADDITIONAL_APPROVAL`, `WORK_IN_PROGRESS`, `JOB_PAUSE_REQUESTED`, `JOB_PAUSED`, `WORK_COMPLETED`, `PAYMENT_PENDING`, `INVOICE_GENERATED`, `COMPLETED`, `VISIT_ONLY`, `RATED`, `CANCELLED`.
3. **Assignment sub-state (`assignmentStatus`):** `SEARCHING`, `OFFERED`, `ACCEPTED`, `DECLINED`, `UNRESPONDED`.

---

## 2. Lifecycle Flowchart

```mermaid
stateDiagram-v2
  [*] --> BOOKING_CREATED
  BOOKING_CREATED --> FINDING_PARTNER
  FINDING_PARTNER --> PARTNER_ASSIGNED : assignPartner
  PARTNER_ASSIGNED --> PARTNER_ACCEPTED : accept / auto-accept
  PARTNER_ASSIGNED --> FINDING_PARTNER : decline / timeout / partner-cancel
  PARTNER_ACCEPTED --> FINDING_PARTNER : partner-cancel (pre-start)
  PARTNER_ACCEPTED --> PARTNER_ON_THE_WAY : lifecycle API
  PARTNER_ON_THE_WAY --> PARTNER_ARRIVED : lifecycle API
  PARTNER_ARRIVED --> JOB_STARTED : start-job OTP / fallback A / fallback B
  JOB_STARTED --> ADDITIONAL_APPROVAL : propose-changes
  JOB_STARTED --> WORK_IN_PROGRESS : skip changes
  ADDITIONAL_APPROVAL --> WORK_IN_PROGRESS : customer approves / rejects
  WORK_IN_PROGRESS --> VISIT_ONLY : rejected quote + close-visit-only
  WORK_IN_PROGRESS --> JOB_PAUSE_REQUESTED : pause-request
  JOB_PAUSE_REQUESTED --> JOB_PAUSED : customer approves pause
  JOB_PAUSE_REQUESTED --> WORK_IN_PROGRESS : customer rejects pause
  JOB_PAUSED --> WORK_IN_PROGRESS : resume-job (with photo)
  WORK_IN_PROGRESS --> WORK_COMPLETED : completion-photos (unpaid)
  WORK_IN_PROGRESS --> COMPLETED : completion-photos (already paid)
  WORK_COMPLETED --> PAYMENT_PENDING : awaiting cash / online
  PAYMENT_PENDING --> COMPLETED : collect-cash / razorpay verify / webhook
  COMPLETED --> INVOICE_GENERATED : PDF generated
  INVOICE_GENERATED --> RATED : customer review
  BOOKING_CREATED --> CANCELLED : customer/admin cancel
  PARTNER_ACCEPTED --> CANCELLED : customer/admin cancel
  JOB_STARTED --> CANCELLED : partner-cancel (post-start) / admin
```

---

## 3. State Transition Table

| State (`lifecycleStatus` / `status`) | Triggered By | API / Mechanism | Firestore Fields Updated | Allowed Next | Forbidden |
|---|---|---|---|---|---|
| `BOOKING_CREATED` / `New` | Customer / Admin | Client create + `partnerAssignmentQueue` | `bookingCode`, `scheduledAt`, `quoted*`, `approvalPriceSnapshot` | `FINDING_PARTNER`, `CANCELLED` | `COMPLETED`, `JOB_STARTED` |
| `FINDING_PARTNER` / `New` | Queue / Reassign / Partner Cancel | `assignPartner` | `technicianId: null`, `findingPartnerSince` | `PARTNER_ASSIGNED`, `CANCELLED` | `JOB_STARTED` |
| `PARTNER_ASSIGNED` / `Assigned` | Dispatch / Admin | `/api/bookings/assign` | `technicianId`, `assignmentOfferedAt`, `partnerAssignments[]`, `busySlots` | `PARTNER_ACCEPTED`, `FINDING_PARTNER`, `CANCELLED` | `COMPLETED` |
| `PARTNER_ACCEPTED` / `Assigned` | Partner / Auto-accept | `/api/bookings/assignment-response` | `assignmentStatus: ACCEPTED`, `assignmentRespondedAt` | `PARTNER_ON_THE_WAY`, `PARTNER_ARRIVED`, `JOB_STARTED`, `FINDING_PARTNER` (cancel) | `COMPLETED` |
| `PARTNER_ON_THE_WAY` / `Assigned` | Partner | `/api/bookings/lifecycle` | `onTheWayAt`, starts GPS watch (`bookingTracking`) | `PARTNER_ARRIVED`, `JOB_STARTED`, `FINDING_PARTNER` (cancel) | `COMPLETED` |
| `PARTNER_ARRIVED` / `Assigned` | Partner | `/api/bookings/lifecycle` | `arrivedAt`, stops travel watch | `JOB_STARTED`, `FINDING_PARTNER` (cancel) | `COMPLETED` |
| `JOB_STARTED` / `InProgress` | Partner (OTP / Code) or Customer (Fallback A) | `start-job`, `start-fallback/respond`, `start-fallback/verify-code` | `startPhoto`, `jobStartedAt`, `startVerification`, deletes OTP | `ADDITIONAL_APPROVAL`, `WORK_IN_PROGRESS`, `JOB_PAUSE_REQUESTED`, `WORK_COMPLETED`, `CANCELLED` | Start if partner has >48h overdue hold |
| `ADDITIONAL_APPROVAL` / `InProgress` | Partner | `/api/bookings/propose-changes` | `extrasApprovalRequest` (`pending`) | `WORK_IN_PROGRESS` (approve/reject) | Normal completion blocked *(except bypass bugs noted)* |
| `WORK_IN_PROGRESS` / `InProgress` | Partner skip / Customer respond / Resume | `propose-changes`, `respond-changes`, `resume-job` | Approved totals/items or rejected status | `ADDITIONAL_APPROVAL`, `VISIT_ONLY` (if rejected), `JOB_PAUSE_REQUESTED`, `WORK_COMPLETED`, `COMPLETED` | Normal completion if quote rejected |
| `JOB_PAUSE_REQUESTED` / `InProgress` | Partner | `/api/bookings/pause-request` | `pauseRequest` (`PENDING`) | `JOB_PAUSED`, `WORK_IN_PROGRESS` | `COMPLETED` |
| `JOB_PAUSED` / `Paused` | Customer / Admin | `/api/bookings/pause-response` | `currentPause`, `pauseHistory[]`, reserves return `busySlots` | `WORK_IN_PROGRESS` (`resume-job`) | `COMPLETED` |
| `VISIT_ONLY` / `Visit Only` | Partner (after quote rejected) | `/api/bookings/close-visit-only` | `visitOnlyClosure`, `companyCommission: 0`, `partnerEarning: visitCharge`, `economicsSnapshotAt` | Terminal | Re-open / cancel by partner |
| `WORK_COMPLETED` / `PAYMENT_PENDING` | Partner | `/api/bookings/completion-photos` | `completionPhotos[]`, `completionPhoto` | `COMPLETED` | Re-quote |
| `COMPLETED` / `Completed` | Payment finalize | `collect-cash`, `confirm-payment`, `razorpay/verify`, `webhook`, `completion-photos` (if prepaid) | `payment`, `economicsSnapshotAt`, `financeSnapshot`, `invoice*` | `INVOICE_GENERATED`, `RATED` | Partner cancel / start / edit |
| `CANCELLED` / `Cancelled` | Customer (2h policy), Partner (post-start), Admin | Client cancel / `partner-cancel` / Admin | `cancellationReason`, `cancelledBy`, `cancelledAt`, releases `busySlots` | Terminal | Call, start, complete |

---

## 4. Operational Guards

1. **500 m Arrival Proximity (`locationCheck.ts`):** Required for `send-start-otp`, `start-job`, `start-fallback/request`, and `start-fallback/verify-code` (admin exempt).
2. **20-Minute Customer Call Gate (`callEligibility.ts`):** Calling unlocks at `scheduledStartMs - 20 min` (server time). Disabled for `Completed`, `Visit Only`, `Cancelled`.
3. **48-Hour Active Booking Hold Policy (`holdPolicy.ts`, `holdPolicyCheck.ts`):** Blocks starting any new job if the partner has another **started or paused** booking unresolved for `> 48 hours` (future unstarted scheduled bookings are excluded). Respects admin `holdPolicyExceptionUntil` / `holdPolicyOverride`. Triggers deduplicated admin alert (`overdue_hold_48h_{bookingId}`).
4. **Partner Cancellation Policy (`cancellationReasons.ts`):** 6 enum reasons (`Personal emergency`, `Vehicle/transport issue`, `Health issue`, `Unable to reach customer location`, `Incorrect service assignment`, `Other` with explanation). Blocked once payment is finalized (`PAID`/`CASH_COLLECTED`/`SETTLED`/`REFUNDED`) or booking is `Completed`/`Visit Only`/`Cancelled`.
5. **Customer Cancellation & Reschedule Policy (`cancellationPolicy.ts`):** Free cancellation/reschedule at `>= 2 hours` before scheduled slot; 5% charge after the 2-hour cutoff; disabled at slot start time.
6. **Mandatory Live Photo Evidence:** Live camera capture required at both job start (`startPhoto`) and job completion (`completionPhotos`). *(See security audit for URL origin validation gaps.)*
7. **Secure OTP Fallback (Item 7):** Never allows starting from last-4 phone digits alone. Requires either explicit customer app confirmation (Option A) or an admin-issued SHA-256-hashed single-use 6-digit code with 15m TTL (Option B).
