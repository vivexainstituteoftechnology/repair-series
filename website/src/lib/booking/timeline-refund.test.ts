import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { getCustomerFourStepTimeline } from "./status";
import {
  cancellationFirestoreFields,
  evaluateCancellation,
  hasVerifiedRazorpayPayment,
} from "./cancellationPolicy";
import type { BookingDoc } from "./types";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

function fakeBooking(partial: Record<string, unknown>): BookingDoc {
  return { id: "b1", ...partial } as unknown as BookingDoc;
}

describe("getCustomerFourStepTimeline", () => {
  it("always returns exactly 4 stages: Booked, Assigned, In Progress, Completed", () => {
    const res = getCustomerFourStepTimeline(fakeBooking({ status: "New", lifecycleStatus: "BOOKING_CREATED" }));
    assert.equal(res.steps.length, 4);
    assert.deepEqual(
      res.steps.map((s) => s.label),
      ["Booked", "Assigned", "In Progress", "Completed"],
    );
    assert.equal(res.stageIndex, 0);
  });

  it("maps lifecycle states cleanly across all 4 stages", () => {
    assert.equal(
      getCustomerFourStepTimeline(fakeBooking({ status: "New", lifecycleStatus: "FINDING_PARTNER" })).stageIndex,
      0,
    );
    assert.equal(
      getCustomerFourStepTimeline(fakeBooking({ status: "Assigned", lifecycleStatus: "PARTNER_ON_THE_WAY" })).stageIndex,
      1,
    );
    assert.equal(
      getCustomerFourStepTimeline(fakeBooking({ status: "Assigned", lifecycleStatus: "PARTNER_ARRIVED" })).stageIndex,
      1,
    );
    assert.equal(
      getCustomerFourStepTimeline(fakeBooking({ status: "InProgress", lifecycleStatus: "DIAGNOSIS" })).stageIndex,
      2,
    );
    assert.equal(
      getCustomerFourStepTimeline(fakeBooking({ status: "Paused", lifecycleStatus: "JOB_PAUSED" })).stageIndex,
      2,
    );
    assert.equal(
      getCustomerFourStepTimeline(fakeBooking({ status: "Completed", lifecycleStatus: "PAYMENT_PENDING" })).stageIndex,
      3,
    );
    assert.equal(
      getCustomerFourStepTimeline(fakeBooking({ status: "Completed", lifecycleStatus: "RATED" })).stageIndex,
      3,
    );
    const vo = getCustomerFourStepTimeline(fakeBooking({ status: "Visit Only", lifecycleStatus: "VISIT_ONLY" }));
    assert.equal(vo.isVisitOnly, true);
    assert.equal(vo.steps[3]?.label, "Visit Only");
  });
});

describe("cancellation refund fields & high-alert wiring", () => {
  it("computes refundableAmountPaise and initial refundTimeline for paid bookings", () => {
    const slotStartMs = Date.now() + 4 * 3600 * 1000;
    const ev = evaluateCancellation({ slotStartMs, paidAmount: 599, alreadyPaid: true });
    const fields = cancellationFirestoreFields(ev);
    assert.equal(fields.refundStatus, "PENDING");
    assert.equal((fields as { refundableAmountPaise?: number }).refundableAmountPaise, 59900);
    const timeline = (fields as { refundTimeline?: Array<{ key: string }> }).refundTimeline;
    assert.ok(Array.isArray(timeline) && timeline.length === 2);
    assert.equal(timeline[0]?.key, "cancelled");
    assert.equal(timeline[1]?.key, "refund_pending");
  });

  it("applies 5% deduction within 2h and skips refund for unpaid bookings", () => {
    const soonMs = Date.now() + 30 * 60 * 1000;
    const paidLate = evaluateCancellation({ slotStartMs: soonMs, paidAmount: 1000, alreadyPaid: true });
    assert.equal(paidLate.chargeAmount, 50);
    assert.equal(paidLate.refundAmount, 950);

    const unpaid = evaluateCancellation({ slotStartMs: soonMs, paidAmount: 1000, alreadyPaid: false });
    const unpaidFields = cancellationFirestoreFields(unpaid);
    assert.equal(unpaidFields.refundStatus, "NOT_REQUIRED");
    assert.equal("refundTimeline" in unpaidFields, false);

    assert.equal(
      hasVerifiedRazorpayPayment({ payment: { status: "PAID", razorpayPaymentId: "pay_123" } }),
      true,
    );
    assert.equal(
      hasVerifiedRazorpayPayment({ payment: { status: "CASH_COLLECTED" } }),
      false,
    );
  });

  it("wires high-alert admin notifications and atomic bulk refund end-to-end", () => {
    const cancelSrc = readSrc("website/src/app/api/bookings/cancel/route.ts");
    const bulkSrc = readSrc("website/src/app/api/admin/bookings/refund-bulk/route.ts");
    const webhookSrc = readSrc("website/src/app/api/payments/razorpay/webhook/route.ts");
    const bellSrc = readSrc("admin-panel/src/components/AdminNotificationBell.jsx");
    const bookingsPageSrc = readSrc("admin-panel/src/pages/BookingsPage.jsx");

    assert.match(cancelSrc, /eventType:\s*"refund_required"/);
    assert.match(cancelSrc, /priority:\s*"high"/);
    assert.match(bulkSrc, /hasAdminRole\(caller,\s*\["superAdmin",\s*"bookingManager"\]\)/);
    assert.match(bulkSrc, /refundStatus:\s*"PROCESSING"/);
    assert.match(bulkSrc, /notifyUser/);
    assert.match(webhookSrc, /refund\.processed/);
    assert.match(bellSrc, /HIGH ALERT/);
    assert.match(bookingsPageSrc, /Refund All Pending/);
    assert.match(bookingsPageSrc, /processBulkBookingRefund/);
  });
});
