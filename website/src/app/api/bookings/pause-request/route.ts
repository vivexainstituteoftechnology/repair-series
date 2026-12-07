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
import {
  getBusySlotDocumentId,
  isPastDateKey,
  isSlotPastForDate,
} from "@/lib/booking/slot-allocation";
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
      reason?: string;
      notes?: string;
      damagedPartImageUrl?: string;
      expectedReturnDate?: string;
      expectedReturnSlotIndex?: number;
    };

    const bookingId = String(body.bookingId || "").trim();
    const reason = String(body.reason || "").trim();
    const notes = String(body.notes || "").trim();
    const damagedPartImageUrl = String(body.damagedPartImageUrl || "").trim();
    const expectedReturnDate = String(body.expectedReturnDate || "").trim();
    const expectedReturnSlotIndex = Number(body.expectedReturnSlotIndex);

    if (!bookingId || !reason) {
      return jsonWithCors(req, { error: "Booking ID and pause reason are required." }, { status: 400 });
    }
    if (!damagedPartImageUrl || !/^https?:\/\//i.test(damagedPartImageUrl)) {
      return jsonWithCors(
        req,
        { error: "Please upload photo evidence of the damaged part or issue." },
        { status: 400 },
      );
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expectedReturnDate) || isPastDateKey(expectedReturnDate)) {
      return jsonWithCors(req, { error: "Select a valid upcoming return date." }, { status: 400 });
    }
    if (!Number.isInteger(expectedReturnSlotIndex) || expectedReturnSlotIndex < 1 || expectedReturnSlotIndex > 10) {
      return jsonWithCors(req, { error: "Select a valid return time slot." }, { status: 400 });
    }
    if (isSlotPastForDate(expectedReturnDate, expectedReturnSlotIndex)) {
      return jsonWithCors(req, { error: "Selected return time slot is already in the past." }, { status: 400 });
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

    const st = String(booking.status || "").toLowerCase();
    if (st !== "inprogress" && st !== "started") {
      return jsonWithCors(
        req,
        { error: "Only started in-progress bookings can be paused." },
        { status: 400 },
      );
    }

    const partnerId = String(booking.technicianId || caller.uid).trim();
    const slotDocId = getBusySlotDocumentId(expectedReturnDate, expectedReturnSlotIndex);
    const slotSnap = await db.doc(`technicians/${partnerId}/busySlots/${slotDocId}`).get();
    if (slotSnap.exists && String(slotSnap.data()?.status || "").toLowerCase() === "busy") {
      return jsonWithCors(
        req,
        { error: "That return slot is already booked. Please choose another available slot." },
        { status: 409 },
      );
    }

    const slotLabel = slotLabelFromIndex(expectedReturnSlotIndex);
    const nowIso = new Date().toISOString();
    const pauseRequest = {
      status: "PENDING",
      reason,
      notes,
      damagedPartImageUrl,
      expectedReturnDate,
      expectedReturnSlotIndex,
      expectedReturnSlotLabel: slotLabel,
      requestedAt: nowIso,
      requestedBy: caller.uid,
    };

    await bookingRef.update({
      pauseRequest,
      lifecycleStatus: LIFECYCLE.JOB_PAUSE_REQUESTED,
      updatedAt: FieldValue.serverTimestamp(),
    });

    await sendBookingNotification({
      eventType: "job_pause_requested",
      bookingId,
      customerId: String(booking.customerId || ""),
      technicianId: partnerId,
      serviceName: String(booking.serviceName || ""),
      bookingCode: String(booking.bookingCode || ""),
      title: "Action Needed: Job Pause Request",
      body: `Your partner asked to pause ${String(booking.serviceName || "your service")} and return on ${expectedReturnDate} (${slotLabel}). Tap to Approve or Reject.`,
      audience: "customer",
      force: true,
    }).catch(() => undefined);

    return jsonWithCors(req, {
      ok: true,
      pauseRequest,
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Failed to request job pause") },
      { status },
    );
  }
}
