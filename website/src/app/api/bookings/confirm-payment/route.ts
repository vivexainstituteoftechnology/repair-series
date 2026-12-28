import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { freezeBookingEconomics } from "@/lib/booking/freeze-economics";
import { fetchRazorpayPaymentById, verifyRazorpayPaymentSignature } from "@/lib/payments/razorpay";
import { bookingPayableAmount } from "@/lib/payments/bookingAmount";
import { sendBookingNotification } from "@/lib/notifications/send";
import {
  generateAndStoreInvoice,
  invoiceSecretsFromEnv,
} from "@/lib/invoice/server";

export const runtime = "nodejs";
export const maxDuration = 30;

const BOOKING_STATUS_COMPLETED = "Completed";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    if (caller.role !== "customer" && caller.role !== "admin" && caller.role !== "internal") {
      throw Object.assign(new Error("Not allowed"), { status: 403 });
    }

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
    const bookingRef = db.doc(`bookings/${bookingId}`);
    const uid = caller.uid;

    const paymentId = String(body.razorpayPaymentId || "").trim();
    const bodyOrderId = String(body.razorpayOrderId || "").trim();
    const signature = String(body.razorpaySignature || "").trim();
    let verifiedRzpPayment: { id: string; orderId: string; status: string; amountPaise: number } | null = null;
    let verifiedOrderId = "";

    // Pre-verify Razorpay gateway details outside transaction (avoid external HTTP inside txn retries)
    if (caller.role === "customer") {
      const preSnap = await bookingRef.get();
      if (!preSnap.exists) {
        return jsonWithCors(req, { error: "Booking not found" }, { status: 404 });
      }
      const preData = (preSnap.data() || {}) as Record<string, unknown>;
      if (String(preData.customerId ?? "") !== String(uid)) {
        return jsonWithCors(req, { error: "Not allowed" }, { status: 403 });
      }
      const prePr = (preData.paymentRequest as Record<string, unknown> | undefined) || {};
      const prePay = (preData.payment as Record<string, unknown> | undefined) || {};
      const storedOrderId = String(prePay.razorpayOrderId ?? prePr.razorpayOrderId ?? "").trim();
      if (!paymentId || !signature) {
        return jsonWithCors(
          req,
          { error: "Online payment confirmation requires verified gateway details" },
          { status: 400 },
        );
      }
      if (!storedOrderId) {
        return jsonWithCors(
          req,
          { error: "No server-created Razorpay order found for this booking", code: "ORDER_NOT_FOUND" },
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
      if (!verifyRazorpayPaymentSignature({ orderId: storedOrderId, paymentId, signature })) {
        return jsonWithCors(req, { error: "Invalid payment signature" }, { status: 400 });
      }
      verifiedRzpPayment = await fetchRazorpayPaymentById(paymentId);
      if (verifiedRzpPayment.orderId !== storedOrderId) {
        return jsonWithCors(
          req,
          { error: "Razorpay payment does not belong to this order" },
          { status: 400 },
        );
      }
      if (verifiedRzpPayment.status !== "captured") {
        return jsonWithCors(req, { error: "Payment has not been captured yet" }, { status: 409 });
      }
      verifiedOrderId = storedOrderId;
    }

    await db.runTransaction(async (txn) => {
      const snap = await txn.get(bookingRef);
      if (!snap.exists) {
        throw Object.assign(new Error("Booking not found"), { status: 404 });
      }
      const data = (snap.data() || {}) as Record<string, unknown>;
      if (caller.role === "customer" && String(data.customerId ?? "") !== String(uid)) {
        throw Object.assign(new Error("Not allowed"), { status: 403 });
      }

      const pr = data.paymentRequest as Record<string, unknown> | undefined;
      if (!pr || String(pr.status ?? "").toLowerCase() !== "pending") {
        throw Object.assign(new Error("No pending payment request"), { status: 400 });
      }
      if (String(pr.method ?? "").toLowerCase() !== "rs_app") {
        throw Object.assign(new Error("Unsupported payment method"), { status: 400 });
      }
      const curStatus = String(data.status || "").toLowerCase();
      const curLifecycle = String(data.lifecycleStatus || "").toUpperCase();
      if (curStatus === "visit only" || curStatus === "visit_only" || curLifecycle === "VISIT_ONLY") {
        throw Object.assign(
          new Error("Booking is already closed as Visit Only. Normal completion is not allowed."),
          { status: 409 },
        );
      }
      const earStatus = String(
        (data.extrasApprovalRequest as { status?: string } | undefined)?.status ?? "",
      ).toLowerCase();
      if (earStatus === "pending" || curLifecycle === "ADDITIONAL_APPROVAL") {
        throw Object.assign(
          new Error("Cannot confirm completion payment while a service or spare parts approval request is pending."),
          { status: 409 },
        );
      }
      if (earStatus === "rejected") {
        throw Object.assign(
          new Error("Customer rejected the quote. Send a new quote or close as Visit Only."),
          { status: 409 },
        );
      }
      const photo = data.completionPhoto as { url?: string } | undefined;
      if (!String(photo?.url ?? "").trim()) {
        throw Object.assign(
          new Error("Technician has not submitted completion photo yet"),
          { status: 400 },
        );
      }
      if (String(data.paymentStatus ?? "").toLowerCase() === "paid") {
        throw Object.assign(new Error("Payment already confirmed"), { status: 400 });
      }

      const existingPayment = (data.payment as Record<string, unknown> | undefined) || {};
      const storedOrderId = String(existingPayment.razorpayOrderId ?? pr.razorpayOrderId ?? "").trim();

      if (caller.role === "customer") {
        if (!verifiedRzpPayment || !verifiedOrderId || storedOrderId !== verifiedOrderId) {
          throw Object.assign(new Error("Razorpay order ID mismatch"), { status: 400, code: "ORDER_MISMATCH" });
        }
        const eventRef = db.doc(`paymentEvents/rzp:${paymentId}`);
        const eventSnap = await txn.get(eventRef);
        if (eventSnap.exists) {
          throw Object.assign(new Error("Payment ID already applied"), { status: 409, code: "REPLAY_DETECTED" });
        }
        const expectedAmount = Number(pr.amount ?? bookingPayableAmount(data));
        const expectedPaise = Math.round(expectedAmount * 100);
        if (expectedPaise > 0 && Math.abs(verifiedRzpPayment.amountPaise - expectedPaise) > 1) {
          throw Object.assign(new Error("Payment amount mismatch"), { status: 409, code: "AMOUNT_MISMATCH" });
        }
        txn.set(eventRef, {
          bookingId,
          method: "ONLINE",
          amount: expectedAmount,
          razorpayOrderId: verifiedOrderId,
          razorpayPaymentId: paymentId,
          source: "confirm-payment",
          processedAt: FieldValue.serverTimestamp(),
        });
      }

      txn.update(bookingRef, {
        paymentStatus: "paid",
        paymentMethod: "rs_app",
        paidAt: FieldValue.serverTimestamp(),
        paymentConfirmedAt: FieldValue.serverTimestamp(),
        status: BOOKING_STATUS_COMPLETED,
        completedAt: FieldValue.serverTimestamp(),
        ...(paymentId
          ? {
              payment: {
                ...existingPayment,
                status: "PAID",
                method: "ONLINE",
                razorpayOrderId: verifiedOrderId || storedOrderId || existingPayment.razorpayOrderId || null,
                razorpayPaymentId: paymentId,
                paidAt: FieldValue.serverTimestamp(),
                verifiedAt: FieldValue.serverTimestamp(),
              },
            }
          : {}),
        paymentRequest: {
          ...pr,
          status: "paid",
          paidAt: FieldValue.serverTimestamp(),
          confirmedBy: caller.role === "customer" ? uid : caller.role,
          confirmSource: "vercel-confirm-payment",
        },
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    await freezeBookingEconomics(db, bookingId).catch((err) => {
      console.error("confirm-payment freeze", (err as Error)?.message);
    });

    const bookingSnap = await bookingRef.get();
    const booking = (bookingSnap.data() || {}) as Record<string, unknown>;

    await generateAndStoreInvoice(db, {
      bookingId,
      booking,
      sendEmail: true,
      secrets: invoiceSecretsFromEnv(),
    }).catch((err) => {
      console.error("confirm-payment invoice", (err as Error)?.message);
    });

    await sendBookingNotification({
      eventType: "completed",
      bookingId,
      customerId: String(booking.customerId || ""),
      technicianId: String(booking.technicianId || ""),
      serviceName: String(booking.serviceName || ""),
      bookingCode: String(booking.bookingCode || ""),
      audience: "both",
    }).catch((err) => {
      console.error("confirm-payment notify", (err as Error)?.message);
    });

    return jsonWithCors(req, { ok: true, bookingId });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    const message = publicErrorMessage(err, "Payment confirmation failed");
    if (status >= 500) console.error("api/bookings/confirm-payment", message);
    return jsonWithCors(req, { error: message }, { status });
  }
}
