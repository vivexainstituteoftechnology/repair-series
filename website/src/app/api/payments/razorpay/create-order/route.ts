import { FieldValue } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { assertBookingAccess, requireApiCaller } from "@/lib/server/auth";
import { createRouteLogger } from "@/lib/server/logger";
import { bookingPayableAmount } from "@/lib/payments/bookingAmount";
import { assertRazorpayApiConfigured, createRazorpayOrder } from "@/lib/payments/razorpay";
import { assertServicesNotComingSoon } from "@/lib/server/comingSoonGuard";
import { normalizeRazorpayContact } from "@/lib/payments/prefill";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  const log = createRouteLogger("/api/payments/razorpay/create-order", req.headers.get("x-request-id"));
  try {
    const caller = await requireApiCaller(req);
    const { keyId: configuredKeyId } = assertRazorpayApiConfigured();

    const body = (await req.json().catch(() => ({}))) as { bookingId?: string };
    const bookingId = String(body.bookingId || "").trim();
    if (!bookingId) {
      return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });
    }

    const db = getAdminDb();
    const bookingRef = db.doc(`bookings/${bookingId}`);
    const snap = await bookingRef.get();
    if (!snap.exists) {
      return jsonWithCors(req, { error: "Booking not found" }, { status: 404 });
    }
    const booking = (snap.data() || {}) as Record<string, unknown>;
    assertBookingAccess(caller, booking);

    const statusLower = String(booking.status || "").toLowerCase();
    if (statusLower === "cancelled" || statusLower === "canceled") {
      return jsonWithCors(req, { error: "Cannot create payment order for a cancelled booking." }, { status: 409 });
    }
    if (booking.serviceId) {
      await assertServicesNotComingSoon(db, [String(booking.serviceId)]);
    }

    const payment = (booking.payment as Record<string, unknown> | undefined) || {};
    const st = String(payment.status ?? booking.paymentStatus ?? "").toUpperCase();
    if (st === "PAID" || st === "CASH_COLLECTED") {
      return jsonWithCors(req, { error: "Already paid" }, { status: 400 });
    }

    const amount = bookingPayableAmount(booking);
    const amountPaise = Math.round(amount * 100);
    if (amountPaise < 100) {
      return jsonWithCors(req, { error: "Nothing to pay" }, { status: 400 });
    }

    let customerName = String(booking.customerName || "").trim();
    let customerContact = normalizeRazorpayContact(
      booking.customerPhone || booking.phone || "",
    );
    let customerEmail = String(booking.customerEmail || "").trim();
    const bookingCustomerId = String(booking.customerId || caller.uid || "").trim();
    if ((!customerContact || !customerName || !customerEmail) && bookingCustomerId) {
      const custSnap = await db.doc(`customers/${bookingCustomerId}`).get().catch(() => null);
      if (custSnap?.exists) {
        const cust = (custSnap.data() || {}) as Record<string, unknown>;
        if (!customerName) customerName = String(cust.name || cust.displayName || "").trim();
        if (!customerContact) {
          customerContact = normalizeRazorpayContact(
            cust.phone || cust.phoneNumber || cust.mobile || "",
          );
        }
        if (!customerEmail) customerEmail = String(cust.email || "").trim();
      }
    }
    const customerMeta = {
      name: customerName,
      contact: customerContact,
      email: customerEmail,
    };
    const bookingCode = String(booking.bookingCode || bookingId.slice(0, 8));
    const description = `Booking #${bookingCode} — ${String(booking.serviceName || "Service")}`;

    const existingOrder = String(payment.razorpayOrderId ?? "").trim();
    const existingAmount = Number(payment.amount ?? 0);
    if (existingOrder && Math.abs(existingAmount - amount) < 0.01) {
      return jsonWithCors(req, {
        orderId: existingOrder,
        amount,
        amountPaise,
        keyId: configuredKeyId,
        bookingId,
        bookingCode,
        description,
        customer: customerMeta,
      });
    }

    const { orderId, keyId } = await createRazorpayOrder({
      amountPaise,
      receipt: bookingId,
      notes: { bookingId, bookingCode, purpose: "booking_payment" },
    });

    await bookingRef.update({
      payment: {
        ...payment,
        status: st === "PAYMENT_PENDING" ? "PAYMENT_PENDING" : "PENDING",
        method: "ONLINE",
        amount,
        razorpayOrderId: orderId,
        razorpayPaymentId: payment.razorpayPaymentId ?? null,
        paidAt: payment.paidAt ?? null,
        verifiedAt: payment.verifiedAt ?? null,
      },
      updatedAt: FieldValue.serverTimestamp(),
    });

    log.info("Created Razorpay booking order", { uid: caller.uid, meta: { bookingId, amountPaise } });
    return jsonWithCors(req, {
      orderId,
      amount,
      amountPaise,
      keyId,
      bookingId,
      bookingCode,
      description,
      customer: customerMeta,
    });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    const code = String((err as { code?: string })?.code || "RAZORPAY_CREATE_ORDER_ERROR");
    log.error("Create Razorpay order failed", {
      errorCode: code,
      meta: { status, reason: String((err as Error)?.message || err).slice(0, 200) },
    });
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not start payment"), code },
      { status },
    );
  }
}
