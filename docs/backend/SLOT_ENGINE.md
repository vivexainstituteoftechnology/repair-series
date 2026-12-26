# Slot Generation & Availability Engine — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **Primary Files:** [scheduling.ts](file:///D:/repair-series/website/src/lib/booking/scheduling.ts), [slots.ts](file:///D:/repair-series/website/src/lib/booking/slots.ts), [technician-slots.ts](file:///D:/repair-series/website/src/lib/booking/technician-slots.ts), [slot-allocation.ts](file:///D:/repair-series/website/src/lib/booking/slot-allocation.ts), [busySlots.ts](file:///D:/repair-series/website/src/lib/server/assignment/busySlots.ts)

---

## 1. Core Scheduling Parameters

| Parameter | Default / Rule | Enforcement |
|---|---|---|
| **Timezone** | `Asia/Kolkata` (`IST`, `+05:30`) | All past-slot checks, labels, and timestamps use IST wall clock |
| **Default Working Hours** | **8:00 AM – 8:00 PM IST** (`startHour: 8`, `endHour: 20`) | `DEFAULT_WORKING_HOURS` across `website/`, `user-app1/`, `admin-panel/schedulingSettings.js` |
| **Hourly Slot Grid** | 12 canonical indices (`1` = 8–9 AM … `12` = 7–8 PM) | `technicians/{id}/busySlots/{YYYY-MM-DD}_{slotIndex}` |
| **Rolling Start Interval** | **15 minutes** (`DEFAULT_ROLLING_SLOT_STEP_MINUTES = 15`) | Hardcoded in `normalizeSchedulingSettings` (ignores Admin UI 30/60 options!) |
| **Minimum Advance Booking** | **30 minutes** (`MIN_ADVANCE_BOOKING_MINUTES = 30`) | Enforced in checkout, `partner-free-slots`, and `assignPartner` (`0` for internal reassignment) |
| **Travel Buffer Between Jobs** | **30 minutes** (`MIN_TRAVEL_BUFFER_MINUTES = 30`) | Enforced via `doBufferedWindowsConflict` |
| **Daily Booking Cap** | `maximumDailyBookings` (default `0` = unlimited in `website`, `8` in `admin-panel`) | Counted via distinct `bookingId`s across the day's `busySlots` |

---

## 2. Rolling Slot Generation Algorithm (Pseudocode)

```text
function generateDurationSlots(durationMinutes, options):
  rounded = clamp(round(durationMinutes / 15) * 15, min=15, max=480)
  step = clamp(options.stepMinutes ?? 15, min=15, max=60)
  workStartMin = (options.workStartHour ?? 8) * 60
  workEndMin   = (options.workEndHour ?? 20) * 60

  slots = []
  for startMin = workStartMin while startMin + rounded <= workEndMin step step:
    endMin = startMin + rounded
    touched = getSlotIndicesForTimeWindow(startMin, endMin)
    slots.push({
      id: "m{startMin}_d{rounded}",
      slotIndex: touched[0],
      startMin, endMin,
      durationMinutes: rounded,
      touchedSlotIndices: touched,
      label: formatMinuteRange(startMin, endMin)
    })
  return slots
```

### Examples (8:00 AM – 8:00 PM = `[480, 1200)`)
- **30-min service:** 47 rolling slots (`8:00–8:30`, `8:15–8:45`, …, `7:30–8:00 PM`).
- **60-min service:** 45 rolling slots (`8:00–9:00`, `8:15–9:15`, …, **`7:00–8:00 PM`**; `7:30–8:30 PM` is excluded!).
- **90-min service:** 43 rolling slots (`8:00–9:30`, `8:15–9:45`, …, `6:30–8:00 PM`).

---

## 3. Buffered Overlap & Partner Window Check

For a candidate partner and requested window `[reqStartMin, reqEndMin)`:

1. **Partner working window intersection (`resolveTechnicianWorkingWindowMin`):**
   - `startMin = max(globalStartMin, partnerStartMin)`
   - `endMin = min(globalEndMin, partnerEndMin)`
   - Reject if `reqStartMin < startMin || reqEndMin > endMin`.
2. **Daily cap check:** Distinct `bookingId` count across day's `busySlots` (excluding `excludeBookingId`) must be `< maximumDailyBookings` when cap > 0.
3. **Sub-hour conflict check (`doesBusySlotBlockWindow` / `doBufferedWindowsConflict`):**
   - If a busy slot is a **manual break** (`reason === "manual"` without `bookedWindows`), the entire hour blocks.
   - Otherwise, for each existing window `[eStart, eEnd)` with buffer `eBuf` (default `travelBufferMinutes = 30`):
     ```text
     conflict = (reqStartMin < eEnd + eBuf) AND (reqEndMin + reqBuf > eStart)
     ```
4. **Atomic Reservation:** `assignPartner` and `pause-response` execute inside a **Firestore `runTransaction`**, reading all day `busySlots` docs first, re-verifying capacity & buffer conflicts, and writing updated `bookedWindows[]` atomically. Concurrent bookings cannot double-book the same partner window.
5. **Slot Release:** On decline, timeout, partner cancel, customer cancel, or reschedule, `releaseBookingBusySlotsTransactional` strips the matching `bookingId` entry from `bookedWindows[]` and deletes the slot doc only if empty and not manually blocked.

---

## 4. Known Discrepancies Across Apps
- `admin-panel/src/utils/technicianSlots.js:8` sets `SCHED_DAY_END_EXCL = 22` (10 PM) instead of `20` (8 PM).
- `admin-panel/src/pages/SchedulingSettingsPage.jsx` lets admins pick `15`, `30`, or `60` for `slotIntervalMinutes`, but `normalizeSchedulingSettings` always overrides it to `15`.
- `admin-panel/src/pages/SchedulingSettingsPage.jsx` has no input field for `minAdvanceBookingMinutes`.
- `admin-panel/src/services/schedulingSettings.js` defaults `maximumDailyBookings: 8`, whereas `website/src/lib/booking/scheduling.ts` defaults to `0` (unlimited).
- Firestore `settings/scheduling` in production must have `workingHours.endHour: 20` if a legacy `18` value was previously saved.
