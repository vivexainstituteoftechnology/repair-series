# Partner Assignment & Dispatch Engine — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **Primary Files:** [assignPartner.ts](file:///D:/repair-series/website/src/lib/server/assignment/assignPartner.ts), [multiCategoryAssignment.ts](file:///D:/repair-series/website/src/lib/server/assignment/multiCategoryAssignment.ts), [assignmentQueue.ts](file:///D:/repair-series/website/src/lib/server/assignment/assignmentQueue.ts), [partnerServices.ts](file:///D:/repair-series/website/src/lib/booking/partnerServices.ts)

---

## 1. Assignment Modes (`POST /api/bookings/assign`)

- **`nearest`** — Automatically finds the best eligible available partner (used by checkout queue, decline/timeout fallback, and partner cancellation reassignment).
- **`specific`** — Admin manually assigns a chosen `technicianId` (still validates working hours, daily cap, and buffered slot conflicts!).
- **`unassign`** — Releases the partner's `busySlots`, resets booking to `New` / `FINDING_PARTNER`, and updates `chat-platform`.

---

## 2. Eligibility Filtering Pipeline

1. **Account & KYC (`isPartnerAssignable`):** Not `suspended`; `kyc.status` (if present) must be `"approved"`; account lifecycle not in `rejected`, `pending`, `under_review`, `incomplete`, `inactive`, `suspended`.
2. **Exclusion List:** Skips any UID in `excludeTechnicianIds` (previous declined, timed-out, or partner-cancelled UIDs).
3. **Category & Service-Type Match (`fetchTechniciansMatchingCategory`):** Matches `categoryId` / `primaryCategoryId` / `categoryIds[]` / `categories[]` / `services[].categoryId`, then checks `technicianMatchesPartnerServices(data, categoryId, serviceTypeId, serviceCategoryId)`.
4. **Working Window & Daily Cap:** Intersects partner working hours with global `settings/scheduling`, checks `maximumDailyBookings`.
5. **Buffered Slot Conflict Check:** Reads `technicians/{id}/busySlots` for the booking date and verifies `travelBufferMinutes` (min 30m) on both sides inside a Firestore transaction.
6. **Ranking (`rankPartnersByDistance`):** Ranks candidates by Haversine distance to booking coordinates (and ranking score where used in Admin Panel).

---

## 3. Multi-Category Assignment & Queue

- When a booking carries multiple `bookingItems[]` across distinct categories (`shouldUseMultiCategoryEngine`), `multiCategoryAssignment.ts` plans and commits one eligible partner per category into `partnerAssignments[]`.
- Bookings awaiting assignment sit in `partnerAssignmentQueue/{bookingId}` and are processed by `POST /api/bookings/process-queue` (`limit` 1–25, default 10).
- **Post-assignment side effects:**
  1. Sends `assigned` push/in-app notification to customer + partner.
  2. Notifies admins (`notifyAdmins`).
  3. Calls `syncChatBookingAssignment()` (`website/src/lib/server/chat-sync.ts`) to sync the isolated `chat-platform` conversation (adding any replaced partner to `revokedPartnerIds`).
  4. Releases the old partner's `busySlots` cleanly after commit.
