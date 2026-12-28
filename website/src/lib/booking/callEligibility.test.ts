import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { CALL_UNLOCK_BEFORE_MINUTES, evaluateCallEligibility } from "./callEligibility";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

describe("callEligibility & privacy policy", () => {
  it("locks calling more than 20 mins before start and unlocks right at -20 min", () => {
    assert.equal(CALL_UNLOCK_BEFORE_MINUTES, 20);
    const startMs = Date.parse("2026-12-28T15:00:00+05:30");

    const early = evaluateCallEligibility(
      { status: "Assigned", scheduledAt: new Date(startMs) },
      startMs - 21 * 60_000,
    );
    assert.equal(early.eligible, false);
    assert.equal(early.reason, "too_early");
    assert.ok(early.unlockAtLabel);

    const exactUnlock = evaluateCallEligibility(
      { status: "Assigned", scheduledAt: new Date(startMs) },
      startMs - 20 * 60_000,
    );
    assert.equal(exactUnlock.eligible, true);
    assert.equal(exactUnlock.reason, "ok");
  });

  it("fails closed on missing time, Completed, Visit Only, and Cancelled", () => {
    assert.equal(evaluateCallEligibility({ status: "Assigned" }, Date.now()).eligible, false);
    assert.equal(
      evaluateCallEligibility({ status: "Completed", scheduledAt: new Date() }, Date.now()).eligible,
      false,
    );
    assert.equal(
      evaluateCallEligibility({ status: "Visit Only", scheduledAt: new Date() }, Date.now()).eligible,
      false,
    );
    assert.equal(
      evaluateCallEligibility({ status: "Cancelled", scheduledAt: new Date() }, Date.now()).eligible,
      false,
    );
  });

  it("enforces unified 20-min server-time gate across API, Customer, and Partner UIs", () => {
    const apiSrc = readSrc("website/src/app/api/bookings/call-eligibility/route.ts");
    const customerDetailSrc = readSrc("website/src/app/dashboard/bookings/[bookingId]/booking-detail.tsx");
    const customerChatSrc = readSrc("website/src/components/chat/booking-chat-launcher.tsx");
    const partnerHookSrc = readSrc("partner-app/src/hooks/useServerCallGate.ts");
    const partnerDetailSrc = readSrc("partner-app/src/screens/jobs/JobDetailScreen.tsx");
    const partnerChatSrc = readSrc("partner-app/src/screens/chat/PartnerChatScreen.tsx");

    // API allows customer & partner and omits phone when ineligible
    assert.match(apiSrc, /isCustomerCaller/);
    assert.match(apiSrc, /requirePartnerBookingAccess/);
    assert.match(apiSrc, /if \(!eligibility\.eligible\)/);
    assert.match(apiSrc, /Cache-Control/);

    // Customer UI never renders raw technicianPhone or unconditional tel: links
    assert.doesNotMatch(customerDetailSrc, /bookingRecord\.technicianPhone/);
    assert.doesNotMatch(customerDetailSrc, /href=\{`tel:\$\{partnerPhone\}`\}/);
    assert.match(customerDetailSrc, /useServerCallGate/);
    assert.match(customerChatSrc, /useServerCallGate/);

    // Partner hook fails closed and verifies via API; screens do not leak phone early
    assert.doesNotMatch(partnerHookSrc, /if \(startMs == null\)[\s\S]{0,80}eligible:\s*true/);
    assert.match(partnerHookSrc, /verifyAndDialCustomer/);
    assert.doesNotMatch(partnerDetailSrc, /customerPhone:\s*booking\.customerPhone/);
    assert.match(partnerDetailSrc, /Phone unlocks at/);
    assert.match(partnerChatSrc, /if \(!chatBooking \|\| !callEligibility\.eligible\)/);
  });
});
