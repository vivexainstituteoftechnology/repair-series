import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { assertBookingAccess, requireApiCaller } from "@/lib/server/auth";
import { applyVerifiedPayment } from "@/lib/payments/applyVerifiedPayment";
import { fetchRazorpayPaymentById, verifyRazorpayPaymentSignature } from "@/lib/payments/razorpay";
import { bookingPayableAmount } from "@/lib/payments/bookingAmount";
import { finalizeBookingIfWorkCompleted } from "@/lib/booking/completeBookingPipeline";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/** Reconcile delayed SDK success — never trust client alone; verify signature when provided. */
export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      razorpaySignature?: string;
    };

    const bookingId = String(body.bookingId || "").trim();
    if (!bookingId) {
      return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });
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
