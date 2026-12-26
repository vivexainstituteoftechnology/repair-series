import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateGroupBookingDurationMinutes,
  parseDurationMinutes,
} from "./duration";
import {
  generateDurationSlots,
  groupSlotsByTimeOfDay,
  isTimeWindowPastForDate,
  resolveBookingSlot,
} from "./slots";
import {
  DEFAULT_ROLLING_SLOT_STEP_MINUTES,
  doBufferedWindowsConflict,
  doIntervalsOverlap,
  normalizeSchedulingSettings,
  resolveTechnicianWorkingWindowMin,
} from "./scheduling";
import {
  computeDurationSlotsAvailability,
  isSlotStillAvailable,
  partnerFreeForWindow,
  type BusySlotEntry,
  type TechnicianDoc,
} from "./slot-allocation";
import {
  buildBusySlotPayload,
  countDistinctDailyBookingsFromRows,
  doesBusySlotBlockWindow,
  releaseBookingFromBusySlotRow,
} from "../server/assignment/busySlots";

test("parseDurationMinutes handles numbers, labels, and invalid values", () => {
  assert.equal(parseDurationMinutes(30), 30);
  assert.equal(parseDurationMinutes("45 mins"), 45);
  assert.equal(parseDurationMinutes("1 hr 30 min"), 90);
  assert.equal(parseDurationMinutes("1.5 hours"), 90);
  assert.equal(parseDurationMinutes(""), 60);
  assert.equal(parseDurationMinutes(null, 45), 45);
});

test("calculateGroupBookingDurationMinutes combines lines and quantities", () => {
  assert.equal(
    calculateGroupBookingDurationMinutes([{ durationMinutes: 30, quantity: 1 }]),
    30,
  );
  assert.equal(
    calculateGroupBookingDurationMinutes([
      { durationMinutes: 45, quantity: 1 },
      { durationMinutes: 45, quantity: 1 },
    ]),
    90,
  );
  assert.equal(
    calculateGroupBookingDurationMinutes([{ durationMinutes: 60, quantity: 2 }]),
    105,
  );
});

test("generateDurationSlots builds 15-min rolling starts for 30m, 60m, and 90m schedules inside 8AM-8PM", () => {
  assert.equal(DEFAULT_ROLLING_SLOT_STEP_MINUTES, 15);

  const s30 = generateDurationSlots(30);
  // 08:00 .. 19:30 in 15-min increments = ((1170 - 480) / 15) + 1 = 47
  assert.equal(s30.length, 47);
  assert.deepEqual(
    s30.slice(0, 4).map((s) => [s.startMin, s.endMin]),
    [
      [480, 510], // 8:00-8:30
      [495, 525], // 8:15-8:45
      [510, 540], // 8:30-9:00
      [525, 555], // 8:45-9:15
    ],
  );
  assert.deepEqual(s30[0].touchedSlotIndices, [1]);
  assert.deepEqual(s30[3].touchedSlotIndices, [1, 2]);
  assert.equal(s30[46].startMin, 1170);
  assert.equal(s30[46].endMin, 1200);

  const s60 = generateDurationSlots(60);
  // 08:00 .. 19:00 in 15-min increments = ((1140 - 480) / 15) + 1 = 45
  assert.equal(s60.length, 45);
  assert.deepEqual(
    s60.slice(0, 5).map((s) => [s.startMin, s.endMin]),
    [
      [480, 540], // 8:00-9:00
      [495, 555], // 8:15-9:15
      [510, 570], // 8:30-9:30
      [525, 585], // 8:45-9:45
      [540, 600], // 9:00-10:00
    ],
  );
  assert.deepEqual(s60[0].touchedSlotIndices, [1]);
  assert.deepEqual(s60[1].touchedSlotIndices, [1, 2]);
  assert.equal(s60[44].startMin, 1140); // 7:00 PM start allowed
  assert.equal(s60[44].endMin, 1200); // 8:00 PM end; 7:30-8:30 PM excluded

  const s90 = generateDurationSlots(90);
  // 08:00 .. 18:30 in 15-min increments = ((1110 - 480) / 15) + 1 = 43
  assert.equal(s90.length, 43);
  assert.deepEqual(
    s90.slice(0, 3).map((s) => [s.startMin, s.endMin]),
    [
      [480, 570], // 8:00-9:30
      [495, 585], // 8:15-9:45
      [510, 600], // 8:30-10:00
    ],
  );
  assert.equal(s90[42].startMin, 1110);
  assert.equal(s90[42].endMin, 1200); // 6:30-8:00 PM; 6:45-8:15 PM excluded

  const resolved = resolveBookingSlot("m510_d30", 1);
  assert.ok(resolved);
  assert.equal(resolved.startMin, 510);
  assert.equal(resolved.endMin, 540);
  assert.equal(resolved.slotIndex, 1);

  const resolvedCrossing = resolveBookingSlot("m495_d60", 1);
  assert.ok(resolvedCrossing);
  assert.equal(resolvedCrossing.startMin, 495);
  assert.equal(resolvedCrossing.endMin, 555);
  assert.deepEqual(resolvedCrossing.touchedSlotIndices, [1, 2]);

  const grouped = groupSlotsByTimeOfDay(s60);
  assert.deepEqual(
    grouped.map((g) => g.key),
    ["morning", "afternoon", "evening"],
  );
});

test("busySlots sub-hour bookedWindows share hours cleanly and roll back safely", () => {
  const createdAt = "SERVER_TS" as unknown as import("firebase-admin/firestore").FieldValue;
  const first = buildBusySlotPayload({
    dateKey: "2030-06-15",
    slotIndex: 1,
    slotLabel: "8:00–8:30 AM",
    bookingId: "booking-1",
    startMin: 480,
    endMin: 510,
    durationMinutes: 30,
    createdAt,
  });

  // 8:00-8:30 AM blocks another overlapping 8:00-8:30 AM request
  assert.equal(doesBusySlotBlockWindow(first, "booking-2", 480, 510), true);
  // 8:00-8:30 AM does NOT block 8:30-9:00 AM inside the same hour
  assert.equal(doesBusySlotBlockWindow(first, "booking-2", 510, 540), false);
  // 8:00-8:30 AM DOES block 8:15-9:15 AM overlap
  assert.equal(doesBusySlotBlockWindow(first, "booking-2", 495, 555), true);

  const merged = buildBusySlotPayload({
    dateKey: "2030-06-15",
    slotIndex: 1,
    slotLabel: "8:30–9:00 AM",
    bookingId: "booking-2",
    existingRow: first,
    startMin: 510,
    endMin: 540,
    durationMinutes: 30,
    createdAt,
  });

  assert.equal(doesBusySlotBlockWindow(merged, "booking-3", 510, 540), true);
  assert.equal(doesBusySlotBlockWindow(merged, "booking-2", 510, 540), false);

  const afterReleaseOne = releaseBookingFromBusySlotRow(merged, "booking-1");
  assert.equal(afterReleaseOne.action, "update");
  assert.equal(afterReleaseOne.patch?.bookingId, "booking-2");

  const updatedRow = {
    ...merged,
    ...(afterReleaseOne.patch || {}),
  };
  const afterReleaseTwo = releaseBookingFromBusySlotRow(updatedRow, "booking-2");
  assert.equal(afterReleaseTwo.action, "delete");
});

test("computeDurationSlotsAvailability checks interval overlaps and multi-category coverage", () => {
  const futureDate = "2035-08-18";
  const allTechnicians: TechnicianDoc[] = [
    {
      id: "tech-ac",
      name: "AC Expert",
      categoryId: "ac",
      verificationStatus: "approved",
      accountStatus: "active",
      lat: 28.4595,
      lng: 77.0266,
    },
    {
      id: "tech-plumb",
      name: "Plumber Expert",
      categoryId: "plumbing",
      verificationStatus: "approved",
      accountStatus: "active",
      lat: 28.4598,
      lng: 77.027,
    },
  ];

  const busyByTech: Record<string, BusySlotEntry[]> = {
    "tech-ac": [
      {
        id: `${futureDate}_2`,
        date: futureDate,
        slotIndex: 2,
        status: "busy",
        bookingId: "b-morning",
        bookedWindows: [{ bookingId: "b-morning", startMin: 540, endMin: 570 }],
      },
    ],
    "tech-plumb": [],
  };

  // 90-min service in AC only: 8:00-9:30 overlaps 9:00-9:30 (blocked), while 9:30-11:00 is FREE!
  const ac90 = computeDurationSlotsAvailability({
    categoryId: "ac",
    durationMinutes: 90,
    userLat: 28.4595,
    userLng: 77.0266,
    dateKey: futureDate,
    radiusKm: 15,
    allTechnicians,
    busyByTech,
  });
  const byStart = new Map(ac90.allSlots.map((s) => [s.startMin, s.availability]));
  assert.equal(byStart.get(480), "booked"); // 8:00-9:30 overlaps 9:00-9:30
  assert.equal(byStart.get(495), "booked"); // 8:15-9:45 overlaps 9:00-9:30
  assert.equal(byStart.get(540), "booked"); // 9:00-10:30 overlaps 9:00-9:30
  assert.equal(byStart.get(555), "booked"); // 9:15-10:45 overlaps 9:00-9:30
  assert.equal(byStart.get(570), "booked"); // 9:30-11:00 within 30m travel buffer after 9:00-9:30
  assert.equal(byStart.get(600), "available"); // 10:00-11:30 starts cleanly after 30m travel buffer!

  // Multi-category 60m checkout requires BOTH tech-ac and tech-plumb free for the exact rolling interval.
  const combo = computeDurationSlotsAvailability({
    categoryId: "ac",
    requiredGroups: [{ categoryId: "ac" }, { categoryId: "plumbing" }],
    durationMinutes: 60,
    userLat: 28.4595,
    userLng: 77.0266,
    dateKey: futureDate,
    radiusKm: 15,
    allTechnicians,
    busyByTech,
  });
  const comboMap = new Map(combo.allSlots.map((s) => [s.startMin, s.availability]));
  assert.equal(comboMap.get(480), "booked"); // 8:00-9:00 within 30m travel buffer before 9:00-9:30
  assert.equal(comboMap.get(495), "booked"); // 8:15-9:15 blocked because tech-ac is busy 9:00-9:30
  assert.equal(comboMap.get(540), "booked"); // 9:00-10:00 blocked because tech-ac is busy 9:00-9:30
  assert.equal(comboMap.get(555), "booked"); // 9:15-10:15 blocked because tech-ac is busy 9:00-9:30
  assert.equal(comboMap.get(600), "available"); // 10:00-11:00 recovers seamlessly after 30m travel buffer!
});

test("interval overlap, travel buffer, multi-partner concurrency, working hours, and daily cap", () => {
  const futureDate = "2035-09-12";
  const createdAt = "SERVER_TS" as unknown as import("firebase-admin/firestore").FieldValue;
  assert.equal(doIntervalsOverlap(480, 540, 540, 600), false); // adjacent touching ends
  assert.equal(doIntervalsOverlap(480, 540, 495, 555), true); // 15-min rolling overlap
  assert.equal(doBufferedWindowsConflict(540, 600, 15, 480, 540, 15), true); // blocked by 15m travel buffer
  assert.equal(doBufferedWindowsConflict(555, 615, 15, 480, 540, 15), false); // 9:15 allowed after 8:00-9:00 + 15m buffer

  // Multi-partner rolling overlap: Partner A busy 8:00-9:00, Partner B free -> 8:15-9:15 remains available!
  const ac1: TechnicianDoc = {
    id: "ac-1",
    name: "AC Partner 1",
    categoryId: "ac",
    verificationStatus: "approved",
    accountStatus: "active",
    lat: 28.4595,
    lng: 77.0266,
  };
  const ac2: TechnicianDoc = {
    id: "ac-2",
    name: "AC Partner 2",
    categoryId: "ac",
    verificationStatus: "approved",
    accountStatus: "active",
    lat: 28.462,
    lng: 77.028,
  };

  const singlePartnerOnly = computeDurationSlotsAvailability({
    categoryId: "ac",
    durationMinutes: 60,
    userLat: 28.4595,
    userLng: 77.0266,
    dateKey: futureDate,
    radiusKm: 0,
    allTechnicians: [ac1],
    busyByTech: {
      "ac-1": [
        {
          id: `${futureDate}_1`,
          date: futureDate,
          slotIndex: 1,
          status: "busy",
          bookingId: "b1",
          bookedWindows: [{ bookingId: "b1", startMin: 480, endMin: 540 }],
        },
      ],
    },
  });
  const s1Map = new Map(singlePartnerOnly.allSlots.map((s) => [s.startMin, s.availability]));
  assert.equal(s1Map.get(480), "booked");
  assert.equal(s1Map.get(495), "booked");
  assert.equal(s1Map.get(510), "booked");
  assert.equal(s1Map.get(525), "booked");
  assert.equal(s1Map.get(540), "booked"); // 9:00-10:00 blocked by mandatory 30m travel buffer after 8:00-9:00
  assert.equal(s1Map.get(555), "booked"); // 9:15-10:15 blocked by mandatory 30m travel buffer
  assert.equal(s1Map.get(570), "available"); // 9:30-10:30 open after 30m travel buffer

  // Add Partner 2 (completely free): 8:00-9:00 and 8:15-9:15 become available again via ac-2!
  const twoPartners = computeDurationSlotsAvailability({
    categoryId: "ac",
    durationMinutes: 60,
    userLat: 28.4595,
    userLng: 77.0266,
    dateKey: futureDate,
    radiusKm: 0,
    allTechnicians: [ac1, ac2],
    busyByTech: {
      "ac-1": [
        {
          id: `${futureDate}_1`,
          date: futureDate,
          slotIndex: 1,
          status: "busy",
          bookingId: "b1",
          bookedWindows: [{ bookingId: "b1", startMin: 480, endMin: 540 }],
        },
      ],
      "ac-2": [],
    },
  });
  const s2Map = new Map(twoPartners.allSlots.map((s) => [s.startMin, s.availability]));
  assert.equal(s2Map.get(495), "available"); // served by ac-2 while ac-1 works 8:00-9:00

  // Travel buffer = 15m crosses hour boundary from slotIndex 1 (8:00-9:00) into slotIndex 2 (9:00-10:00)
  const bufferedAvailability = computeDurationSlotsAvailability({
    categoryId: "ac",
    durationMinutes: 60,
    userLat: 28.4595,
    userLng: 77.0266,
    dateKey: futureDate,
    radiusKm: 0,
    allTechnicians: [ac1],
    busyByTech: {
      "ac-1": [
        {
          id: `${futureDate}_1`,
          date: futureDate,
          slotIndex: 1,
          status: "busy",
          bookingId: "b1",
          bookedWindows: [{ bookingId: "b1", startMin: 480, endMin: 540, bufferMinutes: 15 }],
        },
      ],
    },
    scheduling: normalizeSchedulingSettings({ travelBufferMinutes: 15 }),
  });
  const bufMap = new Map(bufferedAvailability.allSlots.map((s) => [s.startMin, s.availability]));
  assert.equal(bufMap.get(540), "booked"); // 9:00-10:00 blocked by 15m travel buffer after 8:00-9:00
  assert.equal(bufMap.get(555), "available"); // 9:15-10:15 allowed!

  // Working hours + partner custom working hours + maximumDailyBookings
  const restrictedPartner: TechnicianDoc & { workingHours?: { startHour: number; endHour: number } } = {
    ...ac1,
    workingHours: { startHour: 9, endHour: 13 },
  };
  assert.deepEqual(
    resolveTechnicianWorkingWindowMin(
      restrictedPartner as unknown as Record<string, unknown>,
      { startHour: 8, endHour: 18 },
    ),
    { startMin: 540, endMin: 780 },
  );
  assert.equal(
    isSlotStillAvailable({
      categoryId: "ac",
      durationMinutes: 60,
      startMin: 480, // 8:00-9:00 before partner's 9:00 start
      endMin: 540,
      userLat: 28.4595,
      userLng: 77.0266,
      dateStr: futureDate,
      slotIndex: 1,
      radiusKm: 0,
      allTechnicians: [restrictedPartner],
      busyByTech: {},
    }),
    false,
  );
  assert.equal(
    isSlotStillAvailable({
      categoryId: "ac",
      durationMinutes: 90,
      startMin: 720, // 12:00-1:30 exceeds partner's 1:00 PM end
      endMin: 810,
      userLat: 28.4595,
      userLng: 77.0266,
      dateStr: futureDate,
      slotIndex: 5,
      radiusKm: 0,
      allTechnicians: [restrictedPartner],
      busyByTech: {},
    }),
    false,
  );

  // Daily booking cap counts distinct bookingIds even if one booking spans multiple hours
  const multiHourRow1 = buildBusySlotPayload({
    dateKey: futureDate,
    slotIndex: 1,
    slotLabel: "8:00–9:30 AM",
    bookingId: "b-long",
    startMin: 480,
    endMin: 570,
    durationMinutes: 90,
    createdAt,
  });
  const multiHourRow2 = buildBusySlotPayload({
    dateKey: futureDate,
    slotIndex: 2,
    slotLabel: "9:00 - 10:00",
    bookingId: "b-long",
    startMin: 480,
    endMin: 570,
    durationMinutes: 90,
    createdAt,
  });
  assert.equal(countDistinctDailyBookingsFromRows([multiHourRow1, multiHourRow2]), 1);
  assert.equal(countDistinctDailyBookingsFromRows([multiHourRow1, multiHourRow2], "b-long"), 0);

  const busyCapDocs: BusySlotEntry[] = [
    multiHourRow1 as unknown as BusySlotEntry,
    multiHourRow2 as unknown as BusySlotEntry,
  ];
  // With cap = 1, 10:00-11:00 is free of overlap yet blocked by daily cap
  assert.equal(
    partnerFreeForWindow(busyCapDocs, futureDate, [3], 600, 660, null, {
      maximumDailyBookings: 1,
    }),
    false,
  );
  // With cap = 2 (or same booking rescheduling), 10:00-11:00 is allowed
  assert.equal(
    partnerFreeForWindow(busyCapDocs, futureDate, [3], 600, 660, null, {
      maximumDailyBookings: 2,
    }),
    true,
  );
});

test("atomic reservation prevents concurrent overlapping locks and releases cleanly on cancel", () => {
  const createdAt = "SERVER_TS" as unknown as import("firebase-admin/firestore").FieldValue;
  const dateKey = "2035-10-05";
  // Simulated transactional store keyed by slotDocId
  const slotStore = new Map<string, Record<string, unknown>>();

  const tryReserveTx = (
    bookingId: string,
    startMin: number,
    endMin: number,
    indices: number[],
  ): boolean => {
    for (const idx of indices) {
      const existing = slotStore.get(`${dateKey}_${idx}`);
      if (doesBusySlotBlockWindow(existing, bookingId, startMin, endMin)) {
        return false;
      }
    }
    for (const idx of indices) {
      const key = `${dateKey}_${idx}`;
      slotStore.set(
        key,
        buildBusySlotPayload({
          dateKey,
          slotIndex: idx,
          slotLabel: "rolling",
          bookingId,
          existingRow: slotStore.get(key),
          startMin,
          endMin,
          durationMinutes: endMin - startMin,
          createdAt,
        }),
      );
    }
    return true;
  };

  // Race 1: Customer A grabs 8:00-9:00 [480..540]; Customer B grabs overlapping 8:15-9:15 [495..555]
  assert.equal(tryReserveTx("cust-a", 480, 540, [1]), true);
  assert.equal(tryReserveTx("cust-b", 495, 555, [1, 2]), false);

  // Non-overlapping 9:00-10:00 (Customer C) succeeds cleanly right after cust-a!
  assert.equal(tryReserveTx("cust-c", 540, 600, [2]), true);
  // Cancel cust-a: releases slot 1 while keeping slot 2 owned by cust-c
  const slot1Outcome = releaseBookingFromBusySlotRow(slotStore.get(`${dateKey}_1`), "cust-a");
  assert.equal(slot1Outcome.action, "delete");
  slotStore.delete(`${dateKey}_1`);
  // Now Customer B can book 8:00-8:45 (without overlapping cust-c at 9:00)
  assert.equal(tryReserveTx("cust-d", 480, 525, [1]), true);
  // 8:15-9:15 still conflicts with cust-c (540..600)
  assert.equal(tryReserveTx("cust-b", 495, 555, [1, 2]), false);
});

test("minimum 30-minute advance booking window and 30-minute minimum travel buffer", () => {
  const normalized = normalizeSchedulingSettings({ travelBufferMinutes: 0 });
  assert.equal(normalized.travelBufferMinutes, 30);
  assert.equal(normalized.minAdvanceBookingMinutes, 30);

  // At 1:28 PM IST on 2035-09-12:
  // 1:30 PM (810m) and 1:45 PM (825m) are < 30m away -> past/blocked
  // 2:00 PM (840m) is >= 30m away -> eligible
  const now128pm = new Date("2035-09-12T13:28:00+05:30");
  assert.equal(isTimeWindowPastForDate("2035-09-12", 810, now128pm, 30), true);
  assert.equal(isTimeWindowPastForDate("2035-09-12", 825, now128pm, 30), true);
  assert.equal(isTimeWindowPastForDate("2035-09-12", 840, now128pm, 30), false);
});
