import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { hasAdminRole, isSuperAdminCaller } from "@/lib/server/auth";
import { createSaltedOtpHash, verifySaltedOtpHash } from "@/lib/booking/start-otp";
import { verifyWallPanelOtpMatch } from "@/lib/wall-panel/otp";
import { safeJsonLd } from "@/lib/seo/safe-json-ld";
import { isTrustedCloudinaryUrl } from "@/lib/storage/url-check";
import { evaluateCallEligibility } from "@/lib/booking/callEligibility";
import { computePaymentWalletAmounts } from "@/lib/payments/partnerWallet";
import { buildCommercialInvoice } from "@/lib/invoice/server/commercialInvoice";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, "../../app");

describe("QA-03 real per-role RBAC", () => {
  it("distinguishes superAdmin from scoped manager/employee roles", () => {
    assert.equal(isSuperAdminCaller({ uid: "u1", role: "admin", adminRole: "superAdmin" }), true);
    assert.equal(isSuperAdminCaller({ uid: "u2", role: "admin", adminRole: "serviceManager" }), false);
    assert.equal(isSuperAdminCaller({ uid: "u3", role: "admin" }), false);
    assert.equal(hasAdminRole({ uid: "u4", role: "admin", adminRole: "serviceManager" }, ["serviceManager"]), true);
    assert.equal(hasAdminRole({ uid: "u5", role: "admin", adminRole: "wallPanelEmployee" }, ["superAdmin", "bookingManager"]), false);
    assert.equal(hasAdminRole({ uid: "u6", role: "admin" }, ["superAdmin", "serviceManager"]), false);
    assert.equal(hasAdminRole({ uid: "internal", role: "internal" }, ["superAdmin"]), true);
  });
});

describe("QA-05 & QA-14 salted OTP hashing", () => {
  it("verifies matching OTP, rejects wrong OTP, uses unique salts", () => {
    const a = createSaltedOtpHash("4821");
    const b = createSaltedOtpHash("4821");
    assert.notEqual(a.salt, b.salt);
    assert.notEqual(a.hash, b.hash);
    assert.equal(a.hash.includes("4821"), false);
    assert.equal(verifySaltedOtpHash("4821", a.salt, a.hash), true);
    assert.equal(verifySaltedOtpHash("4822", a.salt, a.hash), false);
    assert.equal(verifyWallPanelOtpMatch({ hash: a.hash, salt: a.salt, entered: "4821" }), true);
    assert.equal(verifyWallPanelOtpMatch({ hash: a.hash, salt: a.salt, entered: "0000" }), false);
  });
});

describe("QA-06 visit-only ONLINE safety", () => {
  it("does not credit wallet or mark PAID on unverified ONLINE visit-only closure", () => {
    const src = readFileSync(join(appRoot, "api/bookings/close-visit-only/route.ts"), "utf8");
    assert.match(src, /PAYMENT_PENDING/);
    assert.equal(src.includes('paymentMethod === "ONLINE" ? "PAID"'), false);
    assert.match(src, /releaseBookingBusySlotsTransactional/);
  });
});

describe("QA-07 review PII stripping & ownership", () => {
  it("strips customerPhone and enforces non-owner rejection on both review routes", () => {
    const reviewsSrc = readFileSync(join(appRoot, "api/reviews/route.ts"), "utf8");
    const rateSrc = readFileSync(join(appRoot, "api/bookings/rate/route.ts"), "utf8");
    assert.equal(reviewsSrc.includes("...data"), false);
    assert.equal(reviewsSrc.includes("customerPhone,"), false);
    assert.match(reviewsSrc, /\.limit\(50\)/);
    assert.match(reviewsSrc, /ownerId !== caller\.uid/);
    assert.equal(rateSrc.includes("customerPhone,"), false);
    assert.match(rateSrc, /ownerId !== caller\.uid/);
  });
});

describe("QA-10 & QA-15 source guards", () => {
  it("locks refunds transactionally before calling Razorpay", () => {
    const refundSrc = readFileSync(join(appRoot, "api/admin/bookings/refund/route.ts"), "utf8");
    assert.match(refundSrc, /refundStatus: "PROCESSING"/);
    assert.match(refundSrc, /maxRefundable/);
    assert.match(refundSrc, /runTransaction/);
  });

  it("blocks fallback approve/verify on closed bookings", () => {
    const respondSrc = readFileSync(join(appRoot, "api/bookings/start-fallback/respond/route.ts"), "utf8");
    const verifySrc = readFileSync(join(appRoot, "api/bookings/start-fallback/verify-code/route.ts"), "utf8");
    assert.match(respondSrc, /BOOKING_CLOSED/);
    assert.match(verifySrc, /BOOKING_CLOSED/);
  });
});

describe("QA-27 & QA-28 XSS and URL validators", () => {
  it("escapes HTML-significant chars in JSON-LD", () => {
    const out = safeJsonLd({ name: '</script><script>alert("xss")</script>' });
    assert.equal(out.includes("</script>"), false);
    assert.match(out, /\\u003c\/script\\u003e/);
  });

  it("accepts only HTTPS res.cloudinary.com URLs", () => {
    assert.equal(isTrustedCloudinaryUrl("https://res.cloudinary.com/demo/image/upload/v1/a.jpg"), true);
    assert.equal(isTrustedCloudinaryUrl("http://res.cloudinary.com/demo/image/upload/v1/a.jpg"), false);
    assert.equal(isTrustedCloudinaryUrl("https://res.cloudinary.com.evil.com/a.jpg"), false);
    assert.equal(isTrustedCloudinaryUrl("https://evil.com/a.jpg"), false);
    assert.equal(isTrustedCloudinaryUrl("javascript:alert(1)"), false);
  });
});

describe("QA-33 finance & invoice discount preservation", () => {
  it("computes negative companySharePaise when CASH promo drops customer total below partner earning", () => {
    const out = computePaymentWalletAmounts({
      servicePrice: 500,
      discountAmount: 400,
      customerTotal: 100,
      finalBookingAmount: 100,
      payment: { amount: 100 },
      platformFeePercent: 20,
      financeFormulaVersion: "v3",
    });
    assert.ok(out.companySharePaise < 0);
  });

  it("preserves discount line when extra services are present", () => {
    const inv = buildCommercialInvoice({
      serviceName: "AC Repair",
      servicePrice: 500,
      convenienceFee: 49,
      discountAmount: 100,
      additionalServices: [{ title: "Capacitor", unitPrice: 200, quantity: 1, lineTotal: 200 }],
      finalBookingAmount: 649,
    });
    assert.equal(inv.discountAmount, 100);
    assert.ok(inv.lines.some((l: { label: string; amount: number }) => l.label === "Discount" && l.amount === -100));
    assert.equal(inv.finalAmount, 649);
  });
});

describe("QA-40 call eligibility fails closed", () => {
  it("blocks calling when scheduled time is missing/malformed", () => {
    const res = evaluateCallEligibility({ status: "Assigned" }, Date.now());
    assert.equal(res.eligible, false);
    assert.equal(res.reason, "missing_time");
  });
});
