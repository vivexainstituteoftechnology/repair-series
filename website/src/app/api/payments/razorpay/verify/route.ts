import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { assertBookingAccess, requireApiCaller } from "@/lib/server/auth";
import { applyVerifiedPayment } from "@/lib/payments/applyVerifiedPayment";
import { fetchRazorpayPaymentById, verifyRazorpayPaymentSignature } from "@/lib/payments/razorpay";
import { bookingPayableAmount } from "@/lib/payments/bookingAmount";
import { finalizeBookingIfWorkCompleted } from "@/lib/booking/completeBookingPipeline";
import { confirmCheckoutIntent } from "@/lib/checkout/online-intent";
import { createRouteLogger } from "@/lib/server/logger";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/** Reconcile delayed SDK success — never trust client alone; verify signature when provided. */
export async function POST(req: NextRequest) {
  const log = createRouteLogger("/api/payments/razorpay/verify", req.headers.get("x-request-id"));
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      intentId?: string;
      bookingId?: string;
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      razorpaySignature?: string;
    };

    const intentId = String(body.intentId || "").trim();
    const bookingId = String(body.bookingId || "").trim();
    const bodyOrderId = String(body.razorpayOrderId || "").trim();
    const paymentId = String(body.razorpayPaymentId || "").trim();
    const signature = String(body.razorpaySignature || "").trim();

    // Payment-First checkout intent verification path
    if (intentId) {
      const db = getAdminDb();
      const intentSnap = await db.doc(`checkoutIntents/${intentId}`).get();
      if (!intentSnap.exists) {
        return jsonWithCors(req, { error: "Checkout session not found" }, { status: 404 });
      }
      const intent = (intentSnap.data() || {}) as Record<string, unknown>;
      if (String(intent.customerId || "") !== caller.uid && caller.role !== "admin") {
        return jsonWithCors(req, { error: "Forbidden" }, { status: 403 });
      }

      if (String(intent.status || "") === "COMPLETED") {
        const ids = Array.isArray(intent.bookingIds) ? intent.bookingIds.map(String) : [];
        const codes = Array.isArray(intent.bookingCodes) ? intent.bookingCodes.map(String) : [];
        return jsonWithCors(req, {
          ok: true,
          alreadyPaid: true,
          alreadyCompleted: true,
          status: "PAID",
          intentId,
          bookingId: ids[0] || "",
          bookingIds: ids,
          bookingCode: codes[0] || "",
          bookingCodes: codes,
          serviceName: String(intent.summaryName || "Service"),
          scheduledDate: String(intent.scheduledDate || ""),
          scheduledTime: String(intent.scheduledTime || ""),
          totalAmount: Math.round(Number(intent.amountPaise) || 0) / 100,
        });
      }

      const storedOrderId = String(intent.razorpayOrderId || "").trim();
      if (!paymentId || !signature) {
        return jsonWithCors(
          req,
          { error: "Payment verification requires razorpayPaymentId and razorpaySignature" },
          { status: 400 },
        );
      }
      if (!storedOrderId) {
        return jsonWithCors(
          req,
          { error: "No server-created Razorpay order found for this checkout", code: "ORDER_NOT_FOUND" },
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
      const valid = verifyRazorpayPaymentSignature({
        orderId: storedOrderId,
        paymentId,
        signature,
      });
      if (!valid) {
        return jsonWithCors(req, { error: "Invalid payment signature" }, { status: 400 });
      }

      const expectedPaise = Math.round(Number(intent.amountPaise) || 0);
      const rzpPayment = await fetchRazorpayPaymentById(paymentId);
      if (rzpPayment.orderId !== storedOrderId) {
        return jsonWithCors(req, { error: "Payment does not belong to this order" }, { status: 400 });
      }
      if (rzpPayment.status !== "captured") {
        return jsonWithCors(req, { error: "Payment is not captured yet" }, { status: 409 });
      }
      if (expectedPaise > 0 && Math.abs(rzpPayment.amountPaise - expectedPaise) > 1) {
        return jsonWithCors(
          req,
          { error: "Payment amount mismatch", code: "AMOUNT_MISMATCH" },
          { status: 409 },
        );
      }

      const result = await confirmCheckoutIntent(db, {
        intentId,
        razorpayOrderId: storedOrderId,
        razorpayPaymentId: paymentId,
        amountPaise: rzpPayment.amountPaise,
        source: "verify",
      });

      log.info("checkout_intent_verified", {
        uid: caller.uid,
        meta: {
          intentId,
          bookingId: result.bookingId,
          alreadyCompleted: result.alreadyCompleted,
          paymentId,
        },
      });

      return jsonWithCors(req, {
        ...result,
        status: "PAID",
      });
    }

    if (!bookingId) {
      return jsonWithCors(req, { error: "Missing intentId or bookingId" }, { status: 400 });
    }

    const db = getAdminDb();
    const snap = await db.doc(`bookings/${bookingId}`).get();
    if (!snap.exists) {
      return jsonWithCors(req, { error: "Booking not found" }, { status: 404 });
    }
    const booking = (snap.data() || {}) as Record<string, unknown>;
    assertBookingAccess(caller, booking);

    const payment = (booking.payment as Record<string, unknown> | undefined) || {};
    const st = String(payment.status ?? booking.paymentStatus ?? "").toUpperCase();
    if (st === "PAID" || st === "CASH_COLLECTED") {
      return jsonWithCors(req, { ok: true, status: st, alreadyPaid: true });
    }

    const storedOrderId = String(payment.razorpayOrderId || "").trim();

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
        { error: "No server-created Razorpay order found for this booking", code: "ORDER_NOT_FOUND" },
        { status: 400 }
      );
    }

    if (bodyOrderId && bodyOrderId !== storedOrderId) {
      return jsonWithCors(
        req,
        { error: "Razorpay order ID mismatch", code: "ORDER_MISMATCH" },
        { status: 400 }
      );
    }

    if (!signature) {
      return jsonWithCors(
        req,
        { error: "Payment verification requires razorpaySignature" },
        { status: 400 }
      );
    }

    const valid = verifyRazorpayPaymentSignature({ orderId: storedOrderId, paymentId, signature });
    if (!valid) {
      return jsonWithCors(req, { error: "Invalid payment signature" }, { status: 400 });
    }

    const amount = bookingPayableAmount(booking);
    const expectedPaise = Math.round(amount * 100);
    const rzpPayment = await fetchRazorpayPaymentById(paymentId);
    if (rzpPayment.orderId !== storedOrderId) {
      return jsonWithCors(req, { error: "Payment does not belong to this order" }, { status: 400 });
    }
    if (rzpPayment.status !== "captured") {
      return jsonWithCors(req, { error: "Payment is not captured yet" }, { status: 409 });
    }
    if (expectedPaise > 0 && Math.abs(rzpPayment.amountPaise - expectedPaise) > 1) {
      return jsonWithCors(req, { error: "Payment amount mismatch", code: "AMOUNT_MISMATCH" }, { status: 409 });
    }

    const result = await applyVerifiedPayment(db, {
      bookingId,
      method: "ONLINE",
      amount: rzpPayment.amountPaise > 0 ? rzpPayment.amountPaise / 100 : amount,
      razorpayOrderId: storedOrderId,
      razorpayPaymentId: paymentId,
      idempotencyKey: `rzp:${paymentId}`,
    });

    if (result.applied) {
      await finalizeBookingIfWorkCompleted(db, bookingId);
    }

    return jsonWithCors(req, {
      ok: true,
      applied: result.applied,
      status: result.applied ? "PAID" : "PENDING",
    });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(req, { error: publicErrorMessage(err, "Verification failed") }, { status });
  }
}
