import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { hasAdminRole, requireApiCaller } from "@/lib/server/auth";
import {
  bookingPaidAmount,
  cancellationFirestoreFields,
  evaluateCancellation,
  isBookingOnlinePaid,
  slotStartMsFromBooking,
} from "@/lib/booking/cancellationPolicy";
import { releaseBookingBusySlotsTransactional } from "@/lib/server/assignment/busySlots";
import { sendBookingNotification } from "@/lib/notifications/send";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      reason?: string;
      rollback?: boolean;
    };

    const bookingId = String(body.bookingId || "").trim();
    if (!bookingId) {
      return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });
    }

    const db = getAdminDb();
    const ref = db.doc(`bookings/${bookingId}`);
    const snap = await ref.get();
    if (!snap.exists) {
      return jsonWithCors(req, { error: "Booking not found." }, { status: 404 });
    }

    const data = (snap.data() || {}) as Record<string, unknown>;
    const ownerId = String(data.customerId || "").trim();
    const isAdmin = hasAdminRole(caller, ["superAdmin", "bookingManager"]);
    if (ownerId !== caller.uid && !isAdmin) {
      return jsonWithCors(req, { error: "Not allowed." }, { status: 403 });
    }

    const status = String(data.status ?? "").trim();
    const techId = String(data.technicianId ?? "").trim();
    const dateStr = String(
      data.scheduledSlotDate ?? data.scheduleDateKey ?? data.date ?? "",
    ).trim();
    const slotIndices = Array.isArray(data.reservedSlotIndices)
      ? (data.reservedSlotIndices as unknown[])
          .map(Number)
          .filter((n) => Number.isFinite(n) && n >= 1)
      : data.scheduledSlotIndex != null && Number.isFinite(Number(data.scheduledSlotIndex))
        ? [Number(data.scheduledSlotIndex)]
        : [];

    // Multi-item checkout rollback: strictly limited to brand-new unpaid bookings within 10 min
    if (body.rollback === true) {
      const createdAtMs =
        typeof (data.createdAt as { toDate?: () => Date } | undefined)?.toDate === "function"
          ? (data.createdAt as { toDate: () => Date }).toDate().getTime()
          : 0;
      const ageMs = createdAtMs > 0 ? Date.now() - createdAtMs : 0;
      const isFreshUnpaid =
        ["New", "Assigned", "pending"].includes(status) &&
        !isBookingOnlinePaid(data) &&
        String(data.paymentStatus || "").toLowerCase() !== "cash_collected" &&
        ageMs >= 0 &&
        ageMs <= 10 * 60_000;
      if (!isFreshUnpaid && !isAdmin) {
        return jsonWithCors(req, { error: "Rollback window expired or booking paid." }, { status: 409 });
      }
      if (techId) {
        await releaseBookingBusySlotsTransactional(db, {
          technicianId: techId,
          bookingId,
          dateStr,
          slotIndices,
        }).catch(() => undefined);
      }
      await Promise.all([
        ref.delete(),
        db.doc(`partnerAssignmentQueue/${bookingId}`).delete().catch(() => undefined),
      ]);
      return jsonWithCors(req, { ok: true, bookingId, rolledBack: true });
    }

    const cancellable = ["New", "Assigned", "pending"].includes(status);
    if (!cancellable) {
      return jsonWithCors(
        req,
        { error: "This booking can no longer be cancelled." },
        { status: 409 },
      );
    }

    const evalResult = evaluateCancellation({
      slotStartMs: slotStartMsFromBooking(data),
      paidAmount: bookingPaidAmount(data),
      alreadyPaid: isBookingOnlinePaid(data),
    });
    if (!evalResult.allowed && !isAdmin) {
      return jsonWithCors(
        req,
        { error: "Cancellation is not available at the booking time." },
        { status: 400 },
      );
    }

    const trimmedReason = String(body.reason || "").trim().slice(0, 240);

    await db.runTransaction(async (tx) => {
      const txSnap = await tx.get(ref);
      if (!txSnap.exists) {
        throw Object.assign(new Error("Booking not found."), { status: 404 });
      }
      const txStatus = String(txSnap.data()?.status ?? "").trim();
      if (!["New", "Assigned", "pending"].includes(txStatus)) {
        throw Object.assign(new Error("This booking can no longer be cancelled."), { status: 409 });
      }
      tx.update(ref, {
        status: "Cancelled",
        lifecycleStatus: "CANCELLED",
        cancelledBy: isAdmin && ownerId !== caller.uid ? "admin" : "user",
        ...(trimmedReason ? { cancellationReason: trimmedReason } : {}),
        cancelledAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        ...cancellationFirestoreFields(evalResult),
      });
    });

    if (techId) {
      await releaseBookingBusySlotsTransactional(db, {
        technicianId: techId,
        bookingId,
        dateStr,
        slotIndices,
      }).catch(() => undefined);
    }

    await sendBookingNotification({
      eventType: "cancelled",
      bookingId,
      customerId: ownerId,
      technicianId: techId,
      serviceName: String(data.serviceName || ""),
      bookingCode: String(data.bookingCode || ""),
      audience: "both",
      force: true,
    }).catch(() => undefined);

    return jsonWithCors(req, { ok: true, bookingId, status: "Cancelled" });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not cancel booking.") },
      { status },
    );
  }
}
