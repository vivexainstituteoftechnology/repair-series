import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateGroupBookingDurationMinutes,
  parseDurationMinutes,
} from "./duration";
import { generateDurationSlots, resolveBookingSlot } from "./slots";
import {
  computeDurationSlotsAvailability,
  type BusySlotEntry,
  type TechnicianDoc,
} from "./slot-allocation";
import {
  buildBusySlotPayload,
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

test("generateDurationSlots builds 30m, 60m, and 90m schedules inside 8AM-6PM", () => {
  const s30 = generateDurationSlots(30);
  assert.equal(s30.length, 20);
  assert.equal(s30[0].startMin, 480);
  assert.equal(s30[0].endMin, 510);
  assert.deepEqual(s30[0].touchedSlotIndices, [1]);
  assert.equal(s30[1].startMin, 510);
  assert.equal(s30[1].endMin, 540);
  assert.deepEqual(s30[1].touchedSlotIndices, [1]);

  const s60 = generateDurationSlots(60);
  assert.equal(s60.length, 10);
  assert.equal(s60[0].slotIndex, 1);
  assert.equal(s60[9].slotIndex, 10);

  const s90 = generateDurationSlots(90);
  assert.equal(s90.length, 6);
  assert.equal(s90[0].startMin, 480);
  assert.equal(s90[0].endMin, 570);
  assert.deepEqual(s90[0].touchedSlotIndices, [1, 2]);
  assert.equal(s90[1].startMin, 570);
  assert.equal(s90[1].endMin, 660);
  assert.deepEqual(s90[1].touchedSlotIndices, [2, 3]);

  const resolved = resolveBookingSlot("m510_d30", 1);
  assert.equal(resolved.startMin, 510);
  assert.equal(resolved.endMin, 540);
  assert.equal(resolved.slotIndex, 1);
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
  assert.equal(byStart.get(570), "available"); // 9:30-11:00 starts cleanly at 9:30!

  // Multi-category 60m checkout requires BOTH tech-ac and tech-plumb free at the chosen hour.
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
  const comboMap = new Map(combo.allSlots.map((s) => [s.slotIndex, s.availability]));
  assert.equal(comboMap.get(1), "available");
  assert.equal(comboMap.get(2), "booked"); // blocked because tech-ac is busy 9:00-9:30
  assert.equal(comboMap.get(3), "available");
});
