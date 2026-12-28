import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mapBookingAssignError } from "./allocation";
import { buildSlotDocId } from "@/lib/booking/technician-slots";

const here = dirname(fileURLToPath(import.meta.url));
const userAppBookingService = join(
  here,
  "../../../../",
  "repair-series/src/services/bookingService.js",
);

describe("assignment error mapping", () => {
  it("does not disguise permission-denied as slot unavailable", () => {
    const mapped = mapBookingAssignError({
      code: "permission-denied",
      message: "Missing or insufficient permissions.",
    });
    assert.equal(mapped.code, "ASSIGN_PERMISSION_DENIED");
    assert.match(mapped.message, /permission denied/i);
    assert.equal(/no longer available/i.test(mapped.message), false);
  });

  it("keeps ALL_TECHS_BUSY as slot taken", () => {
    const mapped = mapBookingAssignError({
      code: "ALL_TECHS_BUSY",
      message: "ALL_TECHS_BUSY",
    });
    assert.equal(mapped.code, "ALL_TECHS_BUSY");
  });
});

describe("busy slot document ids", () => {
  it("uses YYYY-MM-DD_slotIndex and differs by hour", () => {
    assert.equal(buildSlotDocId("2026-09-17", 1), "2026-09-17_1");
    assert.equal(buildSlotDocId("2026-09-17", 2), "2026-09-17_2");
    assert.notEqual(buildSlotDocId("2026-09-17", 1), buildSlotDocId("2026-09-17", 2));
  });
});

describe("customer booking uses server assign (Admin SDK APIs)", () => {
  it("Website create/reschedule delegate to server API routes without client booking writes", () => {
    const create = readFileSync(join(here, "create-booking.ts"), "utf8");
    const reschedule = readFileSync(join(here, "reschedule.ts"), "utf8");
    const createApi = readFileSync(join(here, "../../app/api/bookings/create/route.ts"), "utf8");
    const rescheduleApi = readFileSync(join(here, "../../app/api/bookings/reschedule/route.ts"), "utf8");
    assert.equal(create.includes("/api/bookings/create"), true);
    assert.equal(create.includes("firebase-admin"), false);
    assert.equal(create.includes("addDoc("), false);
    assert.equal(create.includes("assignNearestTechnicianAndLockBusySlot"), false);
    assert.equal(createApi.includes("assignPartner("), true);
    assert.equal(reschedule.includes("/api/bookings/reschedule"), true);
    assert.equal(reschedule.includes("firebase-admin"), false);
    assert.equal(reschedule.includes("updateDoc("), false);
    assert.equal(rescheduleApi.includes("assignPartner("), true);
  });

  it("User App bookingService uses server assign API after create", (t) => {
    if (!existsSync(userAppBookingService)) {
      t.skip("Optional legacy Expo app path not found");
      return;
    }
    const src = readFileSync(userAppBookingService, "utf8");
    assert.equal(src.includes("assignPartnerRequest"), true);
    assert.equal(src.includes("assignCreatedBooking"), true);
  });

  it("server assignPartner releases previous busy slots only after commit", () => {
    const assignSrc = readFileSync(join(here, "../server/assignment/assignPartner.ts"), "utf8");
    const commitAt = assignSrc.indexOf("return {\n        success: true,");
    const releaseAt = assignSrc.indexOf("await releasePreviousBookingSlotsAfterCommit(");
    assert.ok(releaseAt > -1 && (commitAt === -1 || releaseAt > commitAt));
  });
});
