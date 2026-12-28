import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  assertRazorpayApiConfigured,
  assertRazorpayWebhookConfigured,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from "./razorpay";
import {
  RAZORPAY_UPI_INTENT_CONFIG,
  normalizeRazorpayContact,
} from "./prefill";

const WEB_ROOT = path.resolve(import.meta.dirname, "../../..");
const REPO_ROOT = path.resolve(WEB_ROOT, "..");

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

function withEnv(vars: Record<string, string | undefined>, fn: () => void) {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

describe("razorpay helpers", () => {
  it("fails closed with 503 when API or webhook secrets are missing", () => {
    withEnv(
      {
        RAZORPAY_KEY_ID: undefined,
        RAZORPAY_KEY_SECRET: undefined,
        RAZORPAY_WEBHOOK_SECRET: undefined,
      },
      () => {
        assert.throws(
          () => assertRazorpayApiConfigured(),
          (err: { status?: number }) => err.status === 503,
        );
        assert.throws(
          () => assertRazorpayWebhookConfigured(),
          (err: { status?: number }) => err.status === 503,
        );
      },
    );
  });

  it("verifies webhook HMAC signature with timingSafeEqual and rejects mismatch or missing secret", () => {
    const secret = "whsec_test_secret_123";
    const body = JSON.stringify({ event: "payment.captured", payload: {} });
    const goodSig = crypto.createHmac("sha256", secret).update(body).digest("hex");

    withEnv({ RAZORPAY_WEBHOOK_SECRET: secret }, () => {
      assert.equal(verifyRazorpayWebhookSignature(body, goodSig), true);
      assert.equal(verifyRazorpayWebhookSignature(body, "0".repeat(goodSig.length)), false);
      assert.equal(verifyRazorpayWebhookSignature(body, ""), false);
    });

    withEnv({ RAZORPAY_WEBHOOK_SECRET: undefined }, () => {
      assert.equal(verifyRazorpayWebhookSignature(body, goodSig), false);
    });
  });

  it("verifies checkout payment HMAC signature and rejects tampered order/payment IDs", () => {
    const keySecret = "rzp_secret_abc";
    const orderId = "order_test_001";
    const paymentId = "pay_test_001";
    const goodSig = crypto
      .createHmac("sha256", keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    withEnv({ RAZORPAY_KEY_ID: "rzp_test_123", RAZORPAY_KEY_SECRET: keySecret }, () => {
      assert.equal(verifyRazorpayPaymentSignature({ orderId, paymentId, signature: goodSig }), true);
      assert.equal(
        verifyRazorpayPaymentSignature({ orderId: "order_other", paymentId, signature: goodSig }),
        false,
      );
      assert.equal(verifyRazorpayPaymentSignature({ orderId, paymentId, signature: "bad" }), false);
    });
  });
});

describe("razorpay end-to-end source invariants", () => {
  it("webhook uses unified rzp idempotency key (no partner_wallet_pay prefix) and 503 config guard", () => {
    const src = readSrc("website/src/app/api/payments/razorpay/webhook/route.ts");
    assert.match(src, /assertRazorpayWebhookConfigured\(\)/);
    assert.match(src, /const idempotencyKey = `rzp:\$\{eventKeyId\}`;/);
    assert.doesNotMatch(src, /partner_wallet_pay:/);
  });

  it("client checkout sends integer amountPaise (not rupees) with script timeout/retry", () => {
    const src = readSrc("website/src/lib/payments/client-checkout.ts");
    assert.match(src, /amount:\s*amountPaise/);
    assert.match(src, /loadRazorpayScript/);
    assert.match(src, /#C86A37/);
    assert.match(src, /payment\.failed/);
  });

  it("wallet settlement hosted page verifies payments with server and supports amountPaise", () => {
    const createOrderSrc = readSrc("website/src/app/api/partners/wallet/pay/create-order/route.ts");
    const verifySrc = readSrc("website/src/app/api/partners/wallet/pay/verify/route.ts");
    const hostedSrc = readSrc("website/src/app/partners/wallet-pay/wallet-pay-client.tsx");
    const partnerApiSrc = readSrc("partner-app/src/services/apiClient.ts");

    assert.match(createOrderSrc, /amountPaise/);
    assert.match(verifySrc, /checkoutToken/);
    assert.match(hostedSrc, /\/api\/partners\/wallet\/pay\/verify/);
    assert.match(partnerApiSrc, /amountPaise:\s*Math\.round\(amountPaise\)/);
  });

  it("partner visit-only ONLINE triggers PaymentCollectionModal and admin refunds wire processBookingRefund", () => {
    const jobDetailSrc = readSrc("partner-app/src/screens/jobs/JobDetailScreen.tsx");
    const bookingsPageSrc = readSrc("admin-panel/src/pages/BookingsPage.jsx");
    const websiteApiSrc = readSrc("admin-panel/src/services/websiteApi.js");
    const partnerCollectSrc = readSrc("website/src/app/api/payments/razorpay/partner-collect/route.ts");
    const refundSrc = readSrc("website/src/app/api/admin/bookings/refund/route.ts");

    assert.match(jobDetailSrc, /setPaymentModalVisible\(true\)|setShowPaymentModal\(true\)|PaymentCollectionModal/);
    assert.match(jobDetailSrc, /Collect Online \(QR \/ UPI\)/);
    assert.match(websiteApiSrc, /export async function processBookingRefund/);
    assert.match(bookingsPageSrc, /processBookingRefund/);
    assert.match(partnerCollectSrc, /assertRazorpayApiConfigured\(\)/);
    assert.match(refundSrc, /assertRazorpayApiConfigured\(\)/);
  });

  it("Android Capacitor app allows Razorpay domains and handles UPI deep-link intents", () => {
    const capCfg = readSrc("user-app1/capacitor.config.ts");
    const manifest = readSrc("user-app1/android/app/src/main/AndroidManifest.xml");
    const mainActivity = readSrc("user-app1/android/app/src/main/java/com/repairseries/app/MainActivity.java");

    assert.match(capCfg, /api\.razorpay\.com/);
    assert.match(capCfg, /checkout\.razorpay\.com/);
    assert.match(manifest, /android:scheme="upi"/);
    assert.match(manifest, /android:scheme="phonepe"/);
    assert.match(mainActivity, /installUpiIntentHandler/);
  });

  it("enforces Payment-First online checkout intents before booking creation and preloads Razorpay", () => {
    const checkoutSrc = readSrc("website/src/app/cart/checkout/cart-checkout.tsx");
    const initOnlineSrc = readSrc("website/src/app/api/checkout/init-online/route.ts");
    const intentHelperSrc = readSrc("website/src/lib/checkout/online-intent.ts");
    const verifySrc = readSrc("website/src/app/api/payments/razorpay/verify/route.ts");
    const webhookSrc = readSrc("website/src/app/api/payments/razorpay/webhook/route.ts");
    const cancelIntentSrc = readSrc("website/src/app/api/checkout/cancel-intent/route.ts");
    const rulesSrc = readSrc("website/firestore.rules");

    // Preload on mount + single init-online call + Retry Payment state
    assert.match(checkoutSrc, /void loadRazorpayScript\(\);/);
    assert.match(checkoutSrc, /\/api\/checkout\/init-online/);
    assert.match(checkoutSrc, /launchRazorpayIntentCheckout/);
    assert.match(checkoutSrc, /Retry Payment/);
    assert.match(checkoutSrc, /Pay & Book/);

    // init-online never creates bookings or locks busySlots
    assert.match(initOnlineSrc, /checkoutIntents/);
    assert.match(initOnlineSrc, /PENDING_PAYMENT/);
    assert.doesNotMatch(initOnlineSrc, /partnerAssignmentQueue/);
    assert.doesNotMatch(initOnlineSrc, /assignPartner\(/);

    // confirmCheckoutIntent atomically prevents duplicate bookings on concurrent verify + webhook
    assert.match(intentHelperSrc, /paymentEvents\/\$\{eventKey\}/);
    assert.match(intentHelperSrc, /status.*=== "COMPLETED"/);
    assert.match(intentHelperSrc, /partnerAssignmentQueue/);
    assert.match(intentHelperSrc, /notifyAdmins/);
    assert.match(intentHelperSrc, /assignmentNeedsReview:\s*true/);

    // Both verify and webhook route checkout intents through confirmCheckoutIntent
    assert.match(verifySrc, /confirmCheckoutIntent/);
    assert.match(webhookSrc, /confirmCheckoutIntent/);
    assert.match(cancelIntentSrc, /PENDING_PAYMENT/);
    assert.match(rulesSrc, /match \/checkoutIntents\/\{intentId\}/);
  });

  it("normalizes Indian phone contacts to +91XXXXXXXXXX and enables UPI Intent config", () => {
    assert.equal(normalizeRazorpayContact("9876543210"), "+919876543210");
    assert.equal(normalizeRazorpayContact("09876543210"), "+919876543210");
    assert.equal(normalizeRazorpayContact("+91 98765-43210"), "+919876543210");
    assert.equal(normalizeRazorpayContact("919876543210"), "+919876543210");
    assert.equal(normalizeRazorpayContact("12345"), "");
    assert.equal(RAZORPAY_UPI_INTENT_CONFIG.method.upi, true);
    assert.equal(
      RAZORPAY_UPI_INTENT_CONFIG.config.display.blocks.upi.instruments[0].flows[0],
      "intent",
    );

    const clientCheckoutSrc = readSrc("website/src/lib/payments/client-checkout.ts");
    const walletPaySrc = readSrc("website/src/app/partners/wallet-pay/wallet-pay-client.tsx");
    const manifestSrc = readSrc("user-app1/android/app/src/main/AndroidManifest.xml");
    assert.match(clientCheckoutSrc, /resolveCustomerPrefill/);
    assert.match(clientCheckoutSrc, /RAZORPAY_UPI_INTENT_CONFIG/);
    assert.match(walletPaySrc, /RAZORPAY_UPI_INTENT_CONFIG/);
    assert.match(walletPaySrc, /prefill:/);
    assert.match(manifestSrc, /com\.google\.android\.apps\.nbu\.paisa\.user/);
    assert.match(manifestSrc, /com\.phonepe\.app/);
  });
});
