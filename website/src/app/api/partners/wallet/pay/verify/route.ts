import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { createRouteLogger } from "@/lib/server/logger";
import { applyPartnerWalletPayment } from "@/lib/payments/applyPartnerWalletPayment";
import {
  fetchRazorpayPaymentById,
  verifyRazorpayPaymentSignature,
} from "@/lib/payments/razorpay";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  const log = createRouteLogger("/api/partners/wallet/pay/verify", req.headers.get("x-request-id"));
  try {
    const body = (await req.json().catch(() => ({}))) as {
      paymentIntentId?: string;
      checkoutToken?: string;
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      razorpaySignature?: string;
    };

    const paymentIntentId = String(body.paymentIntentId || "").trim();
    const checkoutToken = String(body.checkoutToken || "").trim();
    if (!paymentIntentId) {
      return jsonWithCors(req, { error: "Missing paymentIntentId" }, { status: 400 });
    }

    const db = getAdminDb();
    const intentRef = db.doc(`partnerWalletPayments/${paymentIntentId}`);
    const intentSnap = await intentRef.get();
    if (!intentSnap.exists) {
      return jsonWithCors(req, { error: "Payment not found" }, { status: 404 });
    }
    const intent = intentSnap.data() || {};
    const partnerId = String(intent.partnerId || "").trim();

    // Authorize via either Bearer Firebase ID token OR valid short-lived hosted checkoutToken
    const hasBearer = Boolean(req.headers.get("authorization") || req.headers.get("Authorization"));
    if (hasBearer) {
      const caller = await requireApiCaller(req);
      if (partnerId !== caller.uid && caller.role !== "admin" && caller.role !== "internal") {
        return jsonWithCors(req, { error: "Forbidden" }, { status: 403 });
      }
    } else if (checkoutToken && checkoutToken === String(intent.checkoutToken || "")) {
      const exp = intent.checkoutTokenExpiresAt?.toDate?.() as Date | undefined;
      if (exp && exp.getTime() < Date.now()) {
        return jsonWithCors(req, { error: "Checkout token expired" }, { status: 410 });
      }
    } else {
      return jsonWithCors(req, { error: "Unauthorized" }, { status: 401 });
    }

    if (String(intent.status) === "PAID") {
      return jsonWithCors(req, { ok: true, alreadyPaid: true, status: "PAID" });
    }

    const storedOrderId = String(intent.razorpayOrderId || "").trim();
    const bodyOrderId = String(body.razorpayOrderId || "").trim();
    const paymentId = String(body.razorpayPaymentId || "").trim();
    const signature = String(body.razorpaySignature || "").trim();

    if (!paymentId) {
      return jsonWithCors(req, {
        ok: true,
        status: "PENDING",
        message: "Awaiting payment completion",
      });
    }

    if (!storedOrderId) {
      return jsonWithCors(
        req,
        { error: "No server-created Razorpay order found for this settlement", code: "ORDER_NOT_FOUND" },
        { status: 400 },
      );
    }

    if (bodyOrderId && bodyOrderId !== storedOrderId) {
      return jsonWithCors(
        req,
        { error: "Razorpay order ID mismatch", code: "ORDER_MISMATCH" },
        { status: 400 },
      );
    }

    if (!signature) {
      return jsonWithCors(
        req,
        { error: "Payment verification requires razorpaySignature" },
        { status: 400 },
      );
    }

    const valid = verifyRazorpayPaymentSignature({ orderId: storedOrderId, paymentId, signature });
    if (!valid) {
      return jsonWithCors(req, { error: "Invalid payment signature" }, { status: 400 });
    }

    const amountPaise = Math.round(Number(intent.amountPaise) || 0);
    const rzpPayment = await fetchRazorpayPaymentById(paymentId);
    if (rzpPayment.orderId !== storedOrderId) {
      return jsonWithCors(req, { error: "Payment does not belong to this order" }, { status: 400 });
    }
    if (rzpPayment.status !== "captured") {
      return jsonWithCors(req, { error: "Payment is not captured yet" }, { status: 409 });
    }
    if (amountPaise > 0 && Math.abs(rzpPayment.amountPaise - amountPaise) > 1) {
      return jsonWithCors(req, { error: "Payment amount mismatch", code: "AMOUNT_MISMATCH" }, { status: 409 });
    }

    const result = await applyPartnerWalletPayment(db, {
      partnerId,
      amountPaise: rzpPayment.amountPaise || amountPaise,
      paymentIntentId,
      idempotencyKey: `rzp:${paymentId}`,
      razorpayOrderId: storedOrderId,
      razorpayPaymentId: paymentId,
      sourceType: "RAZORPAY",
    });

    log.info("Verified partner wallet payment", {
      uid: partnerId,
      meta: { paymentIntentId, paymentId, applied: result.applied },
    });
    return jsonWithCors(req, { ok: true, applied: result.applied, status: "PAID" });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    const code = String((err as { code?: string })?.code || "WALLET_VERIFY_ERROR");
    log.error("Verify partner wallet payment failed", {
      errorCode: code,
      meta: { status, reason: String((err as Error)?.message || err).slice(0, 200) },
    });
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Verification failed"), code },
      { status },
    );
  }
}
