import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { assertBookingAccess, requireApiCaller } from "@/lib/server/auth";
import { bookingPayableAmount } from "@/lib/payments/bookingAmount";
import { fetchRazorpayCapturedPayment } from "@/lib/payments/razorpay";
import { applyVerifiedPayment } from "@/lib/payments/applyVerifiedPayment";
import { finalizeBookingIfWorkCompleted } from "@/lib/booking/completeBookingPipeline";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function GET(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const bookingId = String(new URL(req.url).searchParams.get("bookingId") || "").trim();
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
    let payStatus = String(payment.status ?? booking.paymentStatus ?? "PENDING").toUpperCase();
    let paid = payStatus === "PAID" || payStatus === "CASH_COLLECTED";

    // Actively reconcile against Razorpay API if pending and an order/link/QR exists
    if (!paid) {
      const orderId = String(payment.razorpayOrderId || "").trim();
      const paymentLinkId = String(payment.razorpayLinkId || "").trim();
      const qrId = String(payment.razorpayQrId || "").trim();
      if (orderId || paymentLinkId || qrId) {
        const remote = await fetchRazorpayCapturedPayment({
          orderId: orderId || undefined,
          paymentLinkId: paymentLinkId || undefined,
          qrId: qrId || undefined,
        }).catch(() => ({ paid: false as const }));

        if (remote.paid && remote.paymentId) {
          const amount =
            remote.amountPaise && remote.amountPaise > 0
              ? remote.amountPaise / 100
              : bookingPayableAmount(booking);

          await applyVerifiedPayment(db, {
            bookingId,
            method: "ONLINE",
            amount,
            razorpayOrderId: remote.orderId || orderId || undefined,
            razorpayPaymentId: remote.paymentId,
            idempotencyKey: `rzp:${remote.paymentId}`,
          });
          await finalizeBookingIfWorkCompleted(db, bookingId);
          payStatus = "PAID";
          paid = true;
        }
      }
    }

    const freshSnap = paid ? await db.doc(`bookings/${bookingId}`).get() : snap;
    const latest = (freshSnap.data() || booking) as Record<string, unknown>;

    return jsonWithCors(req, {
      ok: true,
      bookingId,
      status: String(latest.status || ""),
      paymentStatus: payStatus,
      paid,
      method: String((latest.payment as { method?: string } | undefined)?.method || latest.paymentMethod || ""),
      amount: bookingPayableAmount(latest),
      invoicePdfUrl: String(latest.invoicePdfUrl || "") || undefined,
      invoiceNumber: String(latest.invoiceNumber || "") || undefined,
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Failed to verify payment status") },
      { status },
    );
  }
}
