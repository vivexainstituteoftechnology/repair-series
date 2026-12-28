import { FieldValue } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller, requirePartnerBookingAccess } from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import { applyVerifiedPayment } from "@/lib/payments/applyVerifiedPayment";
import { bookingPayableAmount } from "@/lib/payments/bookingAmount";
import { finalizeCompletedBooking } from "@/lib/booking/completeBookingPipeline";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);

    const body = (await req.json().catch(() => ({}))) as { bookingId?: string };
    const bookingId = String(body.bookingId || "").trim();
    if (!bookingId) {
      return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });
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

    const curStatus = String(booking.status || "").toLowerCase();
    const curLifecycle = String(booking.lifecycleStatus || "").toUpperCase();
    if (
      curStatus === "cancelled" ||
      curStatus === "canceled" ||
      curLifecycle === "CANCELLED"
    ) {
      return jsonWithCors(
        req,
        { error: "Cannot collect cash for a cancelled booking.", code: "BOOKING_CANCELLED" },
        { status: 409 },
      );
    }
    if (curStatus === "visit only" || curStatus === "visit_only" || curLifecycle === "VISIT_ONLY") {
      return jsonWithCors(
        req,
        {
          error: "Booking is already closed as Visit Only. Normal completion is not allowed.",
          code: "BOOKING_VISIT_ONLY_CLOSED",
        },
        { status: 409 },
      );
    }

    const approvalStatus = String(
      (booking.extrasApprovalRequest as { status?: string } | undefined)?.status || "",
    ).toLowerCase();
    if (
      approvalStatus === "pending" ||
      curLifecycle === "ADDITIONAL_APPROVAL"
    ) {
      return jsonWithCors(
        req,
        {
          error:
            "Cannot collect final payment or complete booking while a service or spare parts approval request is pending customer response.",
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

    const amount = bookingPayableAmount(booking);
    const result = await applyVerifiedPayment(db, {
      bookingId,
      method: "CASH",
      amount,
      idempotencyKey: `cash:${bookingId}:${caller.uid}`,
    });

    const photo = booking.completionPhoto as { url?: string } | undefined;
    const photosList = Array.isArray(booking.completionPhotos) ? booking.completionPhotos : [];
    const workDone =
      Boolean(String(photo?.url ?? "").trim()) ||
      photosList.some((p) => Boolean(String((p as { url?: string })?.url ?? "").trim()));
    const status = String(booking.status || "");
    if (workDone && status !== "Completed") {
      await bookingRef.update({
        status: "Completed",
        lifecycleStatus: "COMPLETED",
        completedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    const finalized = workDone ? await finalizeCompletedBooking(db, bookingId) : {};

    return jsonWithCors(req, {
      ok: true,
      applied: result.applied,
      bookingId,
      ...finalized,
    });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(req, { error: publicErrorMessage(err, "Cash collection failed") }, { status });
  }
}
