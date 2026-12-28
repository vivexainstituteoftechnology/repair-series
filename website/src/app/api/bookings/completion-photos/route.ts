import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import {
  requireApiCaller,
  requirePartnerBookingAccess,
} from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { isTrustedCloudinaryUrl } from "@/lib/storage/url-check";
import { bookingPayableAmount } from "@/lib/payments/bookingAmount";
import { applyVerifiedPayment } from "@/lib/payments/applyVerifiedPayment";
import { finalizeCompletedBooking } from "@/lib/booking/completeBookingPipeline";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      photoUrls?: string[];
      notes?: string;
    };

    const bookingId = String(body.bookingId || "").trim();
    const rawUrls = Array.isArray(body.photoUrls) ? body.photoUrls : [];
    const photoUrls = rawUrls
      .map((u) => String(u || "").trim())
      .filter((u) => isTrustedCloudinaryUrl(u))
      .slice(0, 8);

    if (!bookingId) {
      return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });
    }
    if (!photoUrls.length) {
      return jsonWithCors(
        req,
        { error: "Upload at least one completion photo before finishing the job." },
        { status: 400 },
      );
    }

    const db = getAdminDb();
    await assertActivePartnerAccount(db, caller);

    const bookingRef = db.doc(`bookings/${bookingId}`);
    const snap = await bookingRef.get();
    if (!snap.exists) {
      return jsonWithCors(req, { error: "Booking not found" }, { status: 404 });
    }

    const booking = (snap.data() || {}) as Record<string, unknown>;
    requirePartnerBookingAccess(caller, booking);

    const status = String(booking.status || "").toLowerCase();
    const curLifecycle = String(booking.lifecycleStatus || "").toUpperCase();
    if (
      status === "cancelled" ||
      status === "visit only" ||
      status === "visit_only" ||
      curLifecycle === LIFECYCLE.VISIT_ONLY
    ) {
      return jsonWithCors(
        req,
        {
          error: `Cannot complete a ${status || "closed"} booking.`,
          code: curLifecycle === LIFECYCLE.VISIT_ONLY ? "BOOKING_VISIT_ONLY_CLOSED" : undefined,
        },
        { status: 400 },
      );
    }
    if (status === "paused") {
      return jsonWithCors(req, { error: "Resume this paused job before completing it." }, { status: 400 });
    }

    const approvalReq = booking.extrasApprovalRequest as { status?: string } | undefined;
    const approvalStatus = String(approvalReq?.status || "").toLowerCase();
    if (approvalStatus === "pending" || curLifecycle === LIFECYCLE.ADDITIONAL_APPROVAL) {
      return jsonWithCors(
        req,
        {
          error:
            "Cannot complete booking while a service or spare parts approval request is pending customer response.",
          code: "PENDING_CUSTOMER_APPROVAL",
        },
        { status: 409 },
      );
    }
    if (approvalStatus === "rejected") {
      return jsonWithCors(
        req,
        {
          error:
            "Customer rejected the proposed quote. Send a new quote or close the booking as Visit Only.",
          code: "QUOTE_REJECTED_DECISION_REQUIRED",
        },
        { status: 409 },
      );
    }

    const nowIso = new Date().toISOString();
    const photosPayload = photoUrls.map((url) => ({ url, uploadedAt: nowIso }));
    const paymentStatus = String(
      (booking.payment as { status?: string } | undefined)?.status ??
        booking.paymentStatus ??
        "",
    ).toUpperCase();
    const alreadyPaidOnline =
      paymentStatus === "PAID" || paymentStatus === "CASH_COLLECTED";

    await bookingRef.update({
      completionPhoto: { url: photoUrls[0], uploadedAt: nowIso },
      completionPhotos: photosPayload,
      lifecycleStatus: alreadyPaidOnline ? LIFECYCLE.COMPLETED : LIFECYCLE.PAYMENT_PENDING,
      ...(alreadyPaidOnline
        ? { status: "Completed", completedAt: booking.completedAt || FieldValue.serverTimestamp() }
        : {}),
      ...(body.notes ? { completionNotes: String(body.notes).trim() } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });

    let finalized: { invoicePdfUrl?: string; invoiceNumber?: string } = {};
    if (alreadyPaidOnline) {
      const amount = bookingPayableAmount(booking);
      const rzpId = String(
        (booking.payment as { razorpayPaymentId?: string } | undefined)?.razorpayPaymentId ||
          `prepaid:${bookingId}`,
      );
      await applyVerifiedPayment(db, {
        bookingId,
        method: paymentStatus === "CASH_COLLECTED" ? "CASH" : "ONLINE",
        amount,
        idempotencyKey: `rzp:${rzpId}`,
      }).catch(() => undefined);
      finalized = await finalizeCompletedBooking(db, bookingId);
    }

    return jsonWithCors(req, {
      ok: true,
      alreadyPaid: alreadyPaidOnline,
      completed: alreadyPaidOnline,
      nextStep: alreadyPaidOnline ? "COMPLETED" : "PAYMENT_COLLECTION",
      photoCount: photosPayload.length,
      ...finalized,
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Failed to save completion photos") },
      { status },
    );
  }
}
