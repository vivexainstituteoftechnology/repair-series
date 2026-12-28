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
import { resolveBookingSlot } from "@/lib/booking/slots";
import {
  isPastDateKey,
  partnerFreeForWindow,
  type BusySlotEntry,
} from "@/lib/booking/slot-allocation";
import {
  getSlotIndicesForTimeWindow,
  isTimeWindowPastIst,
  slotLabelFromIndex,
  slotStartHourFromIndex,
} from "@/lib/booking/technician-slots";
import type { TechnicianDoc } from "@/lib/booking/types";
import { loadServerSchedulingSettings } from "@/lib/server/assignment/schedulingConfig";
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
      expectedReturnSlotId?: string;
      expectedReturnStartMin?: number;
      expectedReturnEndMin?: number;
      expectedReturnSlotLabel?: string;
    };

    const bookingId = String(body.bookingId || "").trim();
    const reason = String(body.reason || "").trim();
    const notes = String(body.notes || "").trim();
    const damagedPartImageUrl = String(body.damagedPartImageUrl || "").trim();
    const expectedReturnDate = String(body.expectedReturnDate || "").trim();

    if (!bookingId || !reason) {
      return jsonWithCors(req, { error: "Booking ID and pause reason are required." }, { status: 400 });
    }
    if (!damagedPartImageUrl || !isTrustedCloudinaryUrl(damagedPartImageUrl)) {
      return jsonWithCors(
        req,
        { error: "Please upload photo evidence of the damaged part or issue." },
        { status: 400 },
      );
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expectedReturnDate) || isPastDateKey(expectedReturnDate)) {
      return jsonWithCors(req, { error: "Select a valid upcoming return date." }, { status: 400 });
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

    const scheduling = await loadServerSchedulingSettings(db);
    const bookingDuration =
      Number(booking.durationMinutes) > 0 ? Number(booking.durationMinutes) : 60;
    const resolvedSlot = resolveBookingSlot(
      body.expectedReturnSlotId,
      body.expectedReturnSlotIndex,
      {
        stepMinutes: scheduling.slotIntervalMinutes,
        workStartHour: scheduling.workingHours.startHour,
        workEndHour: scheduling.workingHours.endHour,
      },
    );
    const rawStartMin =
      body.expectedReturnStartMin != null && Number.isFinite(Number(body.expectedReturnStartMin))
        ? Number(body.expectedReturnStartMin)
        : resolvedSlot?.startMin != null
          ? resolvedSlot.startMin
          : Number.isInteger(Number(body.expectedReturnSlotIndex))
            ? slotStartHourFromIndex(Number(body.expectedReturnSlotIndex)) * 60
            : NaN;
    const rawEndMin =
      body.expectedReturnEndMin != null && Number.isFinite(Number(body.expectedReturnEndMin))
        ? Number(body.expectedReturnEndMin)
        : resolvedSlot?.endMin != null
          ? resolvedSlot.endMin
          : Number.isFinite(rawStartMin)
            ? rawStartMin + bookingDuration
            : NaN;

    if (
      !Number.isFinite(rawStartMin) ||
      !Number.isFinite(rawEndMin) ||
      rawEndMin <= rawStartMin
    ) {
      return jsonWithCors(req, { error: "Select a valid return time slot." }, { status: 400 });
    }
    if (isTimeWindowPastIst(expectedReturnDate, rawStartMin)) {
      return jsonWithCors(req, { error: "Selected return time slot is already in the past." }, { status: 400 });
    }

    const touchedIndices = getSlotIndicesForTimeWindow(rawStartMin, rawEndMin);
    const expectedReturnSlotIndex =
      touchedIndices[0] ??
      (Number.isInteger(Number(body.expectedReturnSlotIndex))
        ? Number(body.expectedReturnSlotIndex)
        : 1);

    const partnerId = String(booking.technicianId || caller.uid).trim();
    const [techSnap, busySnap] = await Promise.all([
      db.doc(`technicians/${partnerId}`).get(),
      db
        .collection(`technicians/${partnerId}/busySlots`)
        .where("date", "==", expectedReturnDate)
        .get(),
    ]);
    const techDoc = techSnap.exists
      ? ({ id: techSnap.id, ...(techSnap.data() as Record<string, unknown>) } as TechnicianDoc)
      : null;
    const busyEntries: BusySlotEntry[] = busySnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Record<string, unknown>),
    }));

    const isFree = partnerFreeForWindow(
      busyEntries,
      expectedReturnDate,
      touchedIndices,
      rawStartMin,
      rawEndMin,
      bookingId,
      {
        reqBufferMinutes: scheduling.travelBufferMinutes,
        maximumDailyBookings: scheduling.maximumDailyBookings,
        tech: techDoc,
        workingHours: scheduling.workingHours,
      },
    );
    if (!isFree) {
      return jsonWithCors(
        req,
        { error: "That return slot overlaps an existing booking or is outside working hours. Please choose another available slot." },
        { status: 409 },
      );
    }

    const slotLabel =
      String(body.expectedReturnSlotLabel || "").trim() ||
      resolvedSlot?.label ||
      slotLabelFromIndex(expectedReturnSlotIndex);
    const nowIso = new Date().toISOString();
    const pauseRequest = {
      status: "PENDING",
      reason,
      notes,
      damagedPartImageUrl,
      expectedReturnDate,
      expectedReturnSlotIndex,
      ...(resolvedSlot?.id || body.expectedReturnSlotId
        ? { expectedReturnSlotId: String(body.expectedReturnSlotId || resolvedSlot?.id || "") }
        : {}),
      expectedReturnStartMin: rawStartMin,
      expectedReturnEndMin: rawEndMin,
      expectedReturnDurationMinutes: rawEndMin - rawStartMin,
      expectedReturnReservedSlotIndices: touchedIndices,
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

    const { notifyAdmins } = await import("@/lib/notifications/admin-notify");
    await notifyAdmins({
      eventType: "job_pause_requested",
      category: "booking",
      title: `Pause Request (${String(booking.bookingCode || bookingId.slice(0, 8))})`,
      body: `Partner requested pause for ${String(booking.serviceName || "booking")} until ${expectedReturnDate} (${slotLabel}).`,
      bookingId,
      customerId: String(booking.customerId || ""),
      technicianId: partnerId,
      link: "/bookings",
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
