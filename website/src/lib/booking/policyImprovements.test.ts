import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluateCallEligibility } from "./callEligibility";
import { evaluateBookingOverdueHold, MAX_HOLD_DURATION_MS } from "./holdPolicy";
import { isPartnerCancellableBooking } from "./cancellationReasons";

describe("20-minute customer call gate", () => {
  const startMs = Date.parse("2026-12-25T15:00:00+05:30"); // 3:00 PM IST

  it("blocks calling at 2:39 PM (21 min before)", () => {
    const now = Date.parse("2026-12-25T14:39:00+05:30");
    const res = evaluateCallEligibility({ status: "Assigned", scheduledAt: new Date(startMs) }, now);
    assert.equal(res.eligible, false);
    assert.equal(res.reason, "too_early");
    assert.ok(res.unlockAtLabel?.includes("2:40"));
  });

  it("enables calling at exactly 2:40 PM (20 min before)", () => {
    const now = Date.parse("2026-12-25T14:40:00+05:30");
    const res = evaluateCallEligibility({ status: "Assigned", scheduledAt: new Date(startMs) }, now);
    assert.equal(res.eligible, true);
    assert.equal(res.reason, "ok");
  });

  it("keeps calling disabled for completed and cancelled bookings", () => {
    const afterStart = Date.parse("2026-12-25T15:05:00+05:30");
    assert.equal(
      evaluateCallEligibility({ status: "Completed", scheduledAt: new Date(startMs) }, afterStart).eligible,
      false,
    );
    assert.equal(
      evaluateCallEligibility({ status: "Cancelled", scheduledAt: new Date(startMs) }, afterStart).eligible,
      false,
    );
  });
});

describe("48-hour active booking hold policy", () => {
  const baseMs = Date.parse("2026-12-21T10:00:00+05:30"); // Mon 10 AM

  it("allows starting new job at exactly 48 hours (not exceeded)", () => {
    const booking = { status: "InProgress", jobStartedAt: baseMs };
    assert.equal(evaluateBookingOverdueHold("b1", booking, baseMs + MAX_HOLD_DURATION_MS), null);
  });

  it("blocks after 48 hours have passed", () => {
    const booking = { status: "Paused", currentPause: { pausedAt: new Date(baseMs).toISOString() }, bookingCode: "BK-101" };
    const hit = evaluateBookingOverdueHold("b1", booking, baseMs + MAX_HOLD_DURATION_MS + 60_000);
    assert.ok(hit);
    assert.equal(hit.bookingCode, "BK-101");
  });

  it("never blocks for future scheduled bookings that have not started", () => {
    const booking = { status: "Assigned", scheduledAt: new Date(baseMs + 72 * 3600_000) };
    assert.equal(evaluateBookingOverdueHold("b2", booking, baseMs + 100 * 3600_000), null);
  });

  it("respects active admin hold exception", () => {
    const now = baseMs + MAX_HOLD_DURATION_MS + 3600_000;
    const booking = {
      status: "InProgress",
      jobStartedAt: baseMs,
      holdPolicyExceptionUntil: new Date(now + 3600_000).toISOString(),
    };
    assert.equal(evaluateBookingOverdueHold("b3", booking, now), null);
  });
});

describe("Partner cancellation eligibility", () => {
  it("allows cancelling eligible unpaid assigned booking", () => {
    assert.equal(isPartnerCancellableBooking({ status: "Assigned", paymentStatus: "unpaid" }).ok, true);
  });

  it("blocks cancelling completed, cancelled, or paid bookings", () => {
    assert.equal(isPartnerCancellableBooking({ status: "Completed" }).ok, false);
    assert.equal(isPartnerCancellableBooking({ status: "Cancelled" }).ok, false);
    assert.equal(isPartnerCancellableBooking({ status: "InProgress", payment: { status: "PAID" } }).ok, false);
    assert.equal(isPartnerCancellableBooking({ status: "Visit Only" }).ok, false);
  });
});
