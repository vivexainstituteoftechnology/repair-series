import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import {
  callerOwnsBooking,
  requireApiCaller,
} from "@/lib/server/auth";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { getBusySlotDocumentId } from "@/lib/booking/slot-allocation";
import { slotLabelFromIndex } from "@/lib/booking/technician-slots";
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
      decision?: "approve" | "reject";
      rejectionReason?: string;
    };

    const bookingId = String(body.bookingId || "").trim();
    const decision = String(body.decision || "").toLowerCase();
    const rejectionReason = String(body.rejectionReason || "").trim();

    if (!bookingId || (decision !== "approve" && decision !== "reject")) {
      return jsonWithCors(
        req,
        { error: "bookingId and decision ('approve' or 'reject') are required." },
        { status: 400 },
      );
    }

    const db = getAdminDb();
    const bookingRef = db.doc(`bookings/${bookingId}`);

    let bookingSnapshotData: Record<string, unknown> = {};
    let alreadyResolved = false;

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(bookingRef);
      if (!snap.exists) {
        throw Object.assign(new Error("Booking not found"), { status: 404 });
      }
      const booking = (snap.data() || {}) as Record<string, unknown>;
      bookingSnapshotData = booking;

      if (
        caller.role !== "admin" &&
        caller.role !== "internal" &&
        !callerOwnsBooking(caller, booking)
      ) {
        throw Object.assign(new Error("Only the customer or admin can respond to pause requests."), {
          status: 403,
        });
      }

      const reqObj = booking.pauseRequest as Record<string, unknown> | undefined;
      if (!reqObj || typeof reqObj !== "object") {
        throw Object.assign(new Error("No pause request found on this booking."), { status: 400 });
      }

      const curStatus = String(reqObj.status || "").toUpperCase();
      if (curStatus === "APPROVED" || curStatus === "REJECTED") {
        alreadyResolved = true;
        return;
      }

      const nowIso = new Date().toISOString();
      if (decision === "reject") {
        tx.update(bookingRef, {
          pauseRequest: {
            ...reqObj,
            status: "REJECTED",
            customerResponseAt: nowIso,
            ...(rejectionReason ? { rejectionReason } : {}),
          },
          lifecycleStatus: LIFECYCLE.WORK_IN_PROGRESS,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return;
      }

      const partnerId = String(booking.technicianId || "").trim();
      const dateKey = String(reqObj.expectedReturnDate || "").trim();
      const slotIndex = Number(reqObj.expectedReturnSlotIndex);
      if (!partnerId || !dateKey || !Number.isInteger(slotIndex)) {
        throw Object.assign(new Error("Invalid return slot metadata on pause request."), {
          status: 400,
        });
      }

      const slotDocId = getBusySlotDocumentId(dateKey, slotIndex);
      const slotRef = db.doc(`technicians/${partnerId}/busySlots/${slotDocId}`);
      const slotSnap = await tx.get(slotRef);
      if (slotSnap.exists && String(slotSnap.data()?.status || "").toLowerCase() === "busy") {
        const existingBid = String(slotSnap.data()?.bookingId || "");
        if (existingBid && existingBid !== bookingId) {
          throw Object.assign(
            new Error("The requested return slot is no longer available. Ask partner to select another slot."),
            { status: 409 },
          );
        }
      }

      const slotLabel = String(reqObj.expectedReturnSlotLabel || slotLabelFromIndex(slotIndex));
      const pauseEntry = {
        pauseId: `pause_${Date.now()}`,
        reason: String(reqObj.reason || "Job paused"),
        notes: String(reqObj.notes || ""),
        damagedPartImageUrl: String(reqObj.damagedPartImageUrl || ""),
        expectedReturnDate: dateKey,
        expectedReturnSlotIndex: slotIndex,
        expectedReturnSlotLabel: slotLabel,
        pausedAt: nowIso,
        status: "Paused",
      };

      const prevHistory = Array.isArray(booking.pauseHistory) ? [...booking.pauseHistory] : [];
      prevHistory.push(pauseEntry);

      tx.set(slotRef, {
        date: dateKey,
        slot: slotLabel,
        slotIndex,
        status: "busy",
        reason: "paused_return",
        bookingId,
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.update(bookingRef, {
        status: "Paused",
        lifecycleStatus: LIFECYCLE.JOB_PAUSED,
        pauseRequest: {
          ...reqObj,
          status: "APPROVED",
          customerResponseAt: nowIso,
        },
        currentPause: pauseEntry,
        pauseHistory: prevHistory,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    if (!alreadyResolved) {
      await sendBookingNotification({
        eventType: decision === "approve" ? "job_pause_approved" : "job_pause_rejected",
        bookingId,
        customerId: String(bookingSnapshotData.customerId || ""),
        technicianId: String(bookingSnapshotData.technicianId || ""),
        serviceName: String(bookingSnapshotData.serviceName || ""),
        bookingCode: String(bookingSnapshotData.bookingCode || ""),
        audience: "technician",
        force: true,
      }).catch(() => undefined);
    }

    return jsonWithCors(req, {
      ok: true,
      decision,
      alreadyResolved,
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not process pause response") },
      { status },
    );
  }
}
