import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { hasAdminRole, requireApiCaller } from "@/lib/server/auth";
import { assertRazorpayApiConfigured, processRazorpayRefund } from "@/lib/payments/razorpay";
import { createRouteLogger } from "@/lib/server/logger";
import { notifyUser } from "@/lib/notifications/admin-notify";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  const log = createRouteLogger("/api/admin/bookings/refund", req.headers.get("x-request-id"));
  try {
    const caller = await requireApiCaller(req);
    if (!hasAdminRole(caller, ["superAdmin", "bookingManager"])) {
      throw Object.assign(new Error("Admin access required"), { status: 403 });
    }
    assertRazorpayApiConfigured();

    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      reason?: string;
      amount?: number;
    };

    const bookingId = String(body.bookingId || "").trim();
    if (!bookingId) {
      return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });
    }

    const db = getAdminDb();
    const bookingRef = db.doc(`bookings/${bookingId}`);

    let paymentId = "";
    let refundAmount = 0;
    let bookingCode = bookingId.slice(0, 8);
    let customerId = "";

    // Atomically validate refundable balance and lock booking into PROCESSING before calling Razorpay
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(bookingRef);
      if (!snap.exists) {
        throw Object.assign(new Error("Booking not found"), { status: 404 });
      }
      const booking = (snap.data() || {}) as Record<string, unknown>;
      const payment = (booking.payment as Record<string, unknown> | undefined) || {};
      paymentId = String(payment.razorpayPaymentId || booking.razorpayPaymentId || "").trim();
      if (!paymentId) {
        throw Object.assign(
          new Error("No Razorpay payment ID associated with this booking"),
          { status: 400 },
        );
      }

      const currentRefundStatus = String(booking.refundStatus || "").toUpperCase();
      if (currentRefundStatus === "PROCESSED" || currentRefundStatus === "PROCESSING") {
        throw Object.assign(
          new Error(`Refund already ${currentRefundStatus.toLowerCase()} for this booking`),
          { status: 409 },
        );
      }

      const paidAmount = Math.round(
        Number(payment.amount ?? booking.paidAmount ?? booking.totalAmount ?? 0) * 100,
      ) / 100;
      const alreadyRefunded = Math.round(Number(booking.refundedTotalAmount ?? 0) * 100) / 100;
      const maxRefundable = Math.max(0, Math.round((paidAmount - alreadyRefunded) * 100) / 100);
      if (maxRefundable <= 0) {
        throw Object.assign(new Error("No refundable balance remaining on this booking"), { status: 400 });
      }

      const cancellation = (booking.cancellation as Record<string, unknown> | undefined) || {};
      const cancellationRefund = Number(cancellation.refundAmount);
      const requestedAmount = Number(body.amount);
      const desiredAmount =
        Number.isFinite(requestedAmount) && requestedAmount > 0
          ? Math.round(requestedAmount * 100) / 100
          : Number.isFinite(cancellationRefund) && cancellationRefund > 0
            ? Math.round(cancellationRefund * 100) / 100
            : maxRefundable;

      if (!Number.isFinite(desiredAmount) || desiredAmount <= 0) {
        throw Object.assign(new Error("Invalid refund amount"), { status: 400 });
      }
      if (desiredAmount > maxRefundable + 0.01) {
        throw Object.assign(
          new Error(`Refund amount (₹${desiredAmount}) exceeds refundable balance (₹${maxRefundable}).`),
          { status: 400, code: "REFUND_EXCEEDS_PAID" },
        );
      }

      refundAmount = Math.min(desiredAmount, maxRefundable);
      bookingCode = String(booking.bookingCode || bookingCode);
      customerId = String(booking.customerId || "").trim();

      tx.update(bookingRef, {
        refundStatus: "PROCESSING",
        refundLockedAt: FieldValue.serverTimestamp(),
        refundLockedBy: caller.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    let refundResult: { refundId: string; status?: string; amount?: number };
    try {
      refundResult = await processRazorpayRefund({
        paymentId,
        amountPaise: Math.round(refundAmount * 100),
        notes: {
          bookingId,
          refundedBy: caller.uid,
          reason: String(body.reason || "Booking cancellation refund").slice(0, 200),
        },
      });
    } catch (gwErr) {
      // Unlock state so admin can retry cleanly
      await bookingRef
        .update({
          refundStatus: "FAILED",
          refundError: publicErrorMessage(gwErr, "Gateway refund failed"),
          updatedAt: FieldValue.serverTimestamp(),
        })
        .catch(() => undefined);
      throw gwErr;
    }

    const refundPaise = Math.round(refundAmount * 100);
    const processedIso = new Date().toISOString();
    await bookingRef.update({
      refundStatus: "PROCESSED",
      refundId: refundResult.refundId,
      refundedAmountPaise: refundPaise,
      refundedTotalAmount: FieldValue.increment(refundAmount),
      refundProcessedAt: FieldValue.serverTimestamp(),
      refundProcessedBy: caller.uid,
      refundError: FieldValue.delete(),
      "payment.status": "REFUNDED",
      refund: {
        refundId: refundResult.refundId,
        amount: refundAmount,
        amountPaise: refundPaise,
        currency: "INR",
        status: refundResult.status || "processed",
        processedAt: FieldValue.serverTimestamp(),
        processedBy: caller.uid,
        reason: String(body.reason || "Admin cancellation refund").slice(0, 240),
      },
      refundTimeline: FieldValue.arrayUnion({
        key: "refund_processed",
        label: "Refund Processed",
        at: processedIso,
        amountPaise: refundPaise,
        refundId: refundResult.refundId,
        note: `₹${refundAmount.toLocaleString("en-IN")} refunded via Razorpay`,
      }),
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (customerId) {
      await notifyUser({
        collection: "customers",
        uid: customerId,
        eventType: "refund_processed",
        type: "payment",
        bookingId,
        title: "Refund Processed",
        body: `Your refund of ₹${refundAmount.toLocaleString("en-IN")} for booking #${bookingCode} has been processed.`,
        link: `/dashboard/bookings/${encodeURIComponent(bookingId)}`,
        dedupeKey: `cust_refund_${bookingId}_${refundResult.refundId}`,
      }).catch(() => undefined);
    }

    log.info("booking_refund_processed", {
      uid: caller.uid,
      meta: {
        bookingId,
        refundId: refundResult.refundId,
        amount: refundAmount,
      },
    });

    return jsonWithCors(req, {
      ok: true,
      refundId: refundResult.refundId,
      amount: refundAmount,
      status: "PROCESSED",
    });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    log.error("booking_refund_failed", {
      errorCode: String((err as { code?: string })?.code || status),
      meta: { status, reason: publicErrorMessage(err, "Refund failed") },
    });
    return jsonWithCors(req, { error: publicErrorMessage(err, "Refund failed") }, { status });
  }
}
