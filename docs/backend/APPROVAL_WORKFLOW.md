# Approval, Quote Revision, Visit-Only & Pause Workflows

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **Primary Files:** `propose-changes/route.ts`, `respond-changes/route.ts`, `close-visit-only/route.ts`, `pause-request/route.ts`, `pause-response/route.ts`, `resume-job/route.ts`

---

## 1. Service Replacement & Spare-Part Quotes

1. **Partner Selection (`ServiceAndSparePartsModal.tsx`):** Strictly locked to the booking's trusted `categoryId` (falls back to original `services/{serviceId}.categoryId`). Shows empty state if no eligible active items exist in that category.
2. **Submission (`POST /api/bookings/propose-changes`):**
   - Server resolves `permittedCategoryId` from booking/service doc (never trusts client).
   - Verifies replacement service is active & matches category (`403 CATEGORY_MISMATCH`).
   - Verifies selected variation exists & belongs to service. *(Minor edge case: standalone variation docs with missing `serviceId` pass.)*
   - Verifies every additional service and spare part is active & matches category.
   - Calculates authoritative `proposedNewTotal` & `proposedPartnerEarning` using `financeFromBooking` (with `economicsSnapshotAt: null`).
   - Writes `extrasApprovalRequest` (`status: "pending"`, `isEdit: Boolean(prev)`) and sets `lifecycleStatus: "ADDITIONAL_APPROVAL"`.
   - Notifies Customer (`add_on_approval_needed`) & Admin.
3. **Customer Review (`BookingExtrasApproval` in `website/` & `user-app1/`):**
   - Displays side-by-side **Original** vs **Requested** service cards including `previousVariationName`, `variationName`, prices, `priceDifference`, and spare parts list.
4. **Customer Decision (`POST /api/bookings/respond-changes`):**
   - Runs inside a Firestore `runTransaction` (idempotent if already resolved).
   - **Approve:** Applies replacement service / variation / additional services / spare parts, recalculates & saves booking finance fields, sets `lifecycleStatus: "WORK_IN_PROGRESS"`.
   - **Reject:** Sets `extrasApprovalRequest.status = "rejected"`, stores `rejectionReason`, archives to `changeRequestHistory[]`, sets `lifecycleStatus: "WORK_IN_PROGRESS"`.

---

## 2. Rejected Quote Decision & Visit-Only Closure

When `extrasApprovalRequest.status === "rejected"`:
- Partner App (`JobDetailScreen.tsx`) **hides** the normal Complete Booking slider and renders ONLY two grouped actions inside the bottom sticky footer:
  1. **Send New Quote** (light green `#DCFCE7`, border `#86EFAC`, dark green `#166534` text/icon) → opens `ServiceAndSparePartsModal`.
  2. **Slide to Close as Visit Only** (`SlideToAction`) → calls `POST /api/bookings/close-visit-only`.
- Backend enforces `REJECTION_REQUIRED` in `completion-photos`, `collect-cash`, and `confirm-payment` (`409 QUOTE_REJECTED_DECISION_REQUIRED`).
- **Visit-Only Financial Rules (`close-visit-only/route.ts`):**
  - Reads `visitCharge = settings/general.visitOnlyCharge ?? visitingCharge ?? 99`.
  - Sets `servicePrice: 0`, `additionalServices: []`, `spareParts: []`, `convenienceFee: 0`, `platformFee: 0`, `companyCommission: 0`, `partnerEarning: visitCharge`, `finalAmount: visitCharge`, `status: "Visit Only"`, `lifecycleStatus: "VISIT_ONLY"`.
  - Creates idempotent `paymentEvents/visit_only:{bookingId}`, `walletLedger/visit_only:{bookingId}`, and `technicians/{id}/transactions/visit_only_{bookingId}`.
  - **CRITICAL SECURITY BUG:** Passing `paymentMethod: "ONLINE"` credits `partnerWallets/{techId}.balancePaise` immediately with **zero Razorpay verification**. Documented in [`BUGS_AND_ERRORS_REPORT.md`](../BUGS_AND_ERRORS_REPORT.md).

---

## 3. Job Pause & Resume Flow

1. Partner opens `PauseJobModal`, picks a future return date, fetches free slots via `GET /api/bookings/partner-free-slots`, captures a mandatory damaged-part photo, and calls `POST /api/bookings/pause-request`.
2. Booking moves to `JOB_PAUSE_REQUESTED`; Customer sees `BookingPauseApproval` with photo & proposed return slot.
3. Customer calls `POST /api/bookings/pause-response`:
   - **Approve:** Atomically checks working window, daily cap, and buffered overlaps inside `runTransaction`, reserves partner's return `busySlots` (`reason: "paused_return"`), sets `status: "Paused"`, `lifecycleStatus: "JOB_PAUSED"`.
   - **Reject:** Returns booking to `WORK_IN_PROGRESS` and notifies partner.
4. On return visit, partner captures a resumption photo in `ResumeJobModal` and calls `POST /api/bookings/resume-job` to move back to `WORK_IN_PROGRESS`.
