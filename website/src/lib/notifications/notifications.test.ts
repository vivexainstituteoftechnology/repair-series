import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sendExpoPush } from "./push";
import { deliveryDocId } from "./send";

describe("notification push & dedupe fixes", () => {
  it("reports sent=0 and keeps tokens intact when Expo returns InvalidCredentials for all tickets", async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          data: [
            { status: "error", message: "No FCM credentials", details: { error: "InvalidCredentials" } },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    try {
      const res = await sendExpoPush([
        {
          to: "ExponentPushToken[abc123]",
          title: "New Booking",
          body: "Check booking",
          channelId: "incoming-booking-v2",
          sound: "booking_alert.mp3",
        },
      ]);
      assert.equal(res.sent, 0);
      assert.deepEqual(res.invalid, []);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("counts ok tickets accurately and prunes only DeviceNotRegistered tokens", async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          data: [
            { status: "ok", id: "ticket-1" },
            { status: "error", message: "Not registered", details: { error: "DeviceNotRegistered" } },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    try {
      const res = await sendExpoPush([
        { to: "ExponentPushToken[valid1]", title: "Job Assigned", body: "Open partner app" },
        { to: "ExponentPushToken[dead2]", title: "Job Assigned", body: "Open partner app" },
      ]);
      assert.equal(res.sent, 1);
      assert.deepEqual(res.invalid, ["ExponentPushToken[dead2]"]);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("generates distinct deliveryDocId per technician on booking reassignment", () => {
    const first = deliveryDocId({
      eventType: "assigned",
      bookingId: "bk_123",
      customerId: "cust_1",
      technicianId: "tech_A",
    });
    const second = deliveryDocId({
      eventType: "assigned",
      bookingId: "bk_123",
      customerId: "cust_1",
      technicianId: "tech_B",
    });
    assert.notEqual(first, second);
    assert.ok(first.includes("tech_A"));
    assert.ok(second.includes("tech_B"));
  });
});
