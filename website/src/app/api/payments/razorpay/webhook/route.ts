import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { createRouteLogger } from "@/lib/server/logger";
import { applyVerifiedPayment } from "@/lib/payments/applyVerifiedPayment";
import { applyPartnerWalletPayment } from "@/lib/payments/applyPartnerWalletPayment";
import {
  assertRazorpayWebhookConfigured,
  verifyRazorpayWebhookSignature,
} from "@/lib/payments/razorpay";
import { finalizeBookingIfWorkCompleted } from "@/lib/booking/completeBookingPipeline";
import { confirmCheckoutIntent } from "@/lib/checkout/online-intent";

export const runtime = "nodejs";

type RazorpayWebhookPayload = {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        status?: string;
        notes?: Record<string, string>;
      };
    };
    payment_link?: {
      entity?: {
        id?: string;
        amount?: number;
        amount_paid?: number;
        status?: string;
        notes?: Record<string, string>;
      };
    };
    qr_code?: {
      entity?: {
        id?: string;
        notes?: Record<string, string>;
      };
    };
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
        amount?: number;
        status?: string;
        notes?: Record<string, string>;
      };
    };
  };
};

export async function POST(req: NextRequest) {
  const log = createRouteLogger("/api/payments/razorpay/webhook", req.headers.get("x-request-id"));
  try {
    // Fail loudly with 503 if RAZORPAY_WEBHOOK_SECRET is unset (never pretend signature was invalid)
    assertRazorpayWebhookConfigured();

    const rawBody = await req.text();
    const signature = req.headers.get("x-razorpay-signature") || "";
    if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
      log.warn("Rejected webhook with invalid signature", { errorCode: "INVALID_SIGNATURE" });
      return jsonWithCors(req, { error: "Invalid signature" }, { status: 401 });
    }

    const body = JSON.parse(rawBody) as RazorpayWebhookPayload;
    const event = String(body.event || "");
    if (event === "refund.processed") {
      const rEntity = body.payload?.refund?.entity;
      const refundId = String(rEntity?.id || "").trim();
      const refundPaymentId = String(rEntity?.payment_id || "").trim();
      if (!refundId) {
        return jsonWithCors(req, { ok: true, ignored: true });
      }
      const db = getAdminDb();
      let bookingId = String(rEntity?.notes?.bookingId || "").trim();
      if (!bookingId) {
        const byRefund = await db
          .collection("bookings")
          .where("refundId", "==", refundId)
          .limit(1)
          .get();
        if (!byRefund.empty) bookingId = byRefund.docs[0]!.id;
      }
      if (!bookingId && refundPaymentId) {
        const byPay = await db
          .collection("bookings")
          .where("payment.razorpayPaymentId", "==", refundPaymentId)
          .limit(1)
          .get();
        if (!byPay.empty) bookingId = byPay.docs[0]!.id;
      }
      if (!bookingId) {
        log.warn("Refund webhook not mapped", { meta: { event, refundId, refundPaymentId } });
        return jsonWithCors(req, { ok: true, ignored: true });
      }
      const nowIso = new Date().toISOString();
      await db.doc(`bookings/${bookingId}`).update({
        refundCredited: true,
        refundCreditedAt: FieldValue.serverTimestamp(),
        refundStatus: "PROCESSED",
        refundTimeline: FieldValue.arrayUnion({
          key: "refund_credited",
          label: "Credited to Original Payment Method",
          at: nowIso,
          refundId,
          note: "Credited",
        }),
        updatedAt: FieldValue.serverTimestamp(),
      });
      log.info("Processed refund.processed webhook", { meta: { bookingId, refundId } });
      return jsonWithCors(req, { ok: true, bookingId, refundId, credited: true });
    }
    if (!["payment.captured", "payment_link.paid", "qr_code.credited"].includes(event)) {
      return jsonWithCors(req, { ok: true, ignored: true });
    }

    const entity = body.payload?.payment?.entity;
    const linkEntity = body.payload?.payment_link?.entity;
    const qrEntity = body.payload?.qr_code?.entity;

    const paymentId = String(entity?.id || "").trim();
    const orderId = String(entity?.order_id || "").trim();
    const linkId = String(linkEntity?.id || "").trim();
    const qrId = String(qrEntity?.id || "").trim();
    const status = String(entity?.status || linkEntity?.status || "").toLowerCase();

    if (event === "payment.captured" && (!paymentId || status !== "captured")) {
      return jsonWithCors(req, { ok: true, ignored: true });
    }

    // Unified global idempotency key across verify, payment-status, and webhook
    const eventKeyId = paymentId || linkId || qrId;
    if (!eventKeyId) {
      return jsonWithCors(req, { ok: true, ignored: true });
    }
    const idempotencyKey = `rzp:${eventKeyId}`;

    const db = getAdminDb();
    const notes = {
      ...(qrEntity?.notes || {}),
      ...(linkEntity?.notes || {}),
      ...(entity?.notes || {}),
    };

    if (String(notes.purpose || "") === "partner_wallet_settlement" && paymentId && orderId) {
      const partnerId = String(notes.partnerId || "").trim();
      const paymentIntentId = String(notes.paymentIntentId || "").trim();
      const amountPaise = Math.round(Number(entity?.amount || 0));
      const walletResult = await applyPartnerWalletPayment(db, {
        partnerId,
        amountPaise,
        paymentIntentId,
        idempotencyKey,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        sourceType: "RAZORPAY_WEBHOOK",
      });
      log.info("Processed partner wallet webhook", {
        meta: { event, paymentId, applied: walletResult.applied },
      });
      return jsonWithCors(req, { ok: true, applied: walletResult.applied, partnerWallet: true });
    }

    // Payment-First checkout intent fallback confirmation
    let checkoutIntentId =
      String(notes.purpose || "") === "checkout_intent" ? String(notes.intentId || "").trim() : "";
    if (!checkoutIntentId && orderId) {
      const ciQ = await db
        .collection("checkoutIntents")
        .where("razorpayOrderId", "==", orderId)
        .limit(1)
        .get();
      if (!ciQ.empty) {
        checkoutIntentId = ciQ.docs[0]!.id;
      }
    }
    if (checkoutIntentId && paymentId && orderId) {
      const amountPaise = Math.round(Number(entity?.amount || 0));
      if (amountPaise <= 0) {
        log.warn("Checkout intent webhook missing amount", { meta: { event, checkoutIntentId } });
        return jsonWithCors(req, { error: "Missing payment amount" }, { status: 400 });
      }
      const ciResult = await confirmCheckoutIntent(db, {
        intentId: checkoutIntentId,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        amountPaise,
        source: "webhook",
      });
      log.info("Processed checkout intent webhook", {
        meta: {
          event,
          intentId: checkoutIntentId,
          bookingId: ciResult.bookingId,
          alreadyCompleted: ciResult.alreadyCompleted,
          paymentId,
        },
      });
      return jsonWithCors(req, ciResult);
    }

    let bookingId = String(notes.bookingId || "").trim();
    if (!bookingId && orderId) {
      const q = await db
        .collection("bookings")
        .where("payment.razorpayOrderId", "==", orderId)
        .limit(1)
        .get();
      bookingId = q.empty ? "" : q.docs[0]!.id;
    }
    if (!bookingId && linkId) {
      const q = await db
        .collection("bookings")
        .where("payment.razorpayLinkId", "==", linkId)
        .limit(1)
        .get();
      bookingId = q.empty ? "" : q.docs[0]!.id;
    }
    if (!bookingId && qrId) {
      const q = await db
        .collection("bookings")
        .where("payment.razorpayQrId", "==", qrId)
        .limit(1)
        .get();
      bookingId = q.empty ? "" : q.docs[0]!.id;
    }
    if (!bookingId) {
      const intentQ = orderId
        ? await db
            .collection("partnerWalletPayments")
            .where("razorpayOrderId", "==", orderId)
            .limit(1)
            .get()
        : null;
      if (intentQ && !intentQ.empty) {
        const intent = intentQ.docs[0]!;
        const data = intent.data() || {};
        const walletResult = await applyPartnerWalletPayment(db, {
          partnerId: String(data.partnerId || ""),
          amountPaise: Math.round(Number(entity?.amount || 0)),
          paymentIntentId: intent.id,
          idempotencyKey,
          razorpayOrderId: orderId,
          razorpayPaymentId: paymentId || undefined,
          sourceType: "RAZORPAY_WEBHOOK",
        });
        log.info("Processed mapped wallet webhook", {
          meta: { event, paymentId: eventKeyId, applied: walletResult.applied },
        });
        return jsonWithCors(req, { ok: true, applied: walletResult.applied, partnerWallet: true });
      }
      log.warn("Webhook payment not mapped", { meta: { event, orderId, linkId, qrId } });
      return jsonWithCors(req, { error: "Payment not mapped" }, { status: 404 });
    }

    const amountPaise = Math.round(
      Number(entity?.amount || linkEntity?.amount_paid || linkEntity?.amount || 0),
    );
    if (amountPaise <= 0) {
      log.warn("Webhook missing positive amount", { meta: { event, bookingId } });
      return jsonWithCors(req, { error: "Missing payment amount" }, { status: 400 });
    }

    const result = await applyVerifiedPayment(db, {
      bookingId,
      method: "ONLINE",
      amount: amountPaise / 100,
      razorpayOrderId: orderId || undefined,
      razorpayPaymentId: paymentId || eventKeyId,
      idempotencyKey,
    });

    if (result.applied) {
      await finalizeBookingIfWorkCompleted(db, bookingId);
    }

    log.info("Processed booking payment webhook", {
      meta: { event, bookingId, paymentId: eventKeyId, applied: result.applied },
    });
    return jsonWithCors(req, { ok: true, applied: result.applied, bookingId });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    const code = String((err as { code?: string })?.code || "RAZORPAY_WEBHOOK_ERROR");
    log.error("Razorpay webhook failed", {
      errorCode: code,
      meta: { status, reason: String((err as Error)?.message || err).slice(0, 200) },
    });
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Webhook failed"), code },
      { status },
    );
  }
}
