import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import {
  callerOwnsBooking,
  requireApiCaller,
} from "@/lib/server/auth";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { resolveTechnicianWorkingWindowMin } from "@/lib/booking/scheduling";
import {
  buildSlotDocId,
  getSlotIndicesForTimeWindow,
  getWorkingHourSlotIndices,
  slotLabelFromIndex,
  slotStartHourFromIndex,
} from "@/lib/booking/technician-slots";
import {
  buildBusySlotPayload,
  countDistinctDailyBookingsFromRows,
  doesBusySlotBlockWindow,
} from "@/lib/server/assignment/busySlots";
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
    const scheduling = await loadServerSchedulingSettings(db);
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

      const bookingStatusLower = String(booking.status || "").toLowerCase();
      const bookingLifecycleUpper = String(booking.lifecycleStatus || "").toUpperCase();
      if (
        bookingStatusLower === "cancelled" ||
        bookingStatusLower === "canceled" ||
        bookingStatusLower === "completed" ||
        bookingStatusLower === "visit only" ||
        bookingStatusLower === "visit_only" ||
        bookingLifecycleUpper === LIFECYCLE.VISIT_ONLY
      ) {
        throw Object.assign(
          new Error(`Cannot respond to pause request on a ${booking.status || "closed"} booking.`),
          { status: 409 },
        );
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
      const rawStartMin = Number(reqObj.expectedReturnStartMin);
      const rawEndMin = Number(reqObj.expectedReturnEndMin);
      const rawSlotIndex = Number(reqObj.expectedReturnSlotIndex);

      const startMin = Number.isFinite(rawStartMin)
        ? rawStartMin
        : Number.isInteger(rawSlotIndex) && rawSlotIndex >= 1
          ? slotStartHourFromIndex(rawSlotIndex) * 60
          : NaN;
      const bookingDur =
        Number(reqObj.expectedReturnDurationMinutes) > 0
          ? Number(reqObj.expectedReturnDurationMinutes)
          : Number(booking.durationMinutes) > 0
            ? Number(booking.durationMinutes)
            : 60;
      const endMin = Number.isFinite(rawEndMin) && rawEndMin > startMin
        ? rawEndMin
        : Number.isFinite(startMin)
          ? startMin + bookingDur
          : NaN;

      const reservedIndices =
        Array.isArray(reqObj.expectedReturnReservedSlotIndices) &&
        reqObj.expectedReturnReservedSlotIndices.length > 0
          ? (reqObj.expectedReturnReservedSlotIndices as unknown[])
              .map(Number)
              .filter((n) => Number.isInteger(n) && n >= 1)
          : Number.isFinite(startMin) && Number.isFinite(endMin)
            ? getSlotIndicesForTimeWindow(startMin, endMin)
            : Number.isInteger(rawSlotIndex)
              ? [rawSlotIndex]
              : [];

      const slotIndex = reservedIndices[0] ?? rawSlotIndex;
      if (
        !partnerId ||
        !dateKey ||
        !Number.isFinite(startMin) ||
        !Number.isFinite(endMin) ||
        !reservedIndices.length
      ) {
        throw Object.assign(new Error("Invalid return slot metadata on pause request."), {
          status: 400,
        });
      }

      const techRef = db.doc(`technicians/${partnerId}`);
      const allDayIndices = [...new Set([
        ...getWorkingHourSlotIndices(
          Math.min(8, scheduling.workingHours.startHour),
          Math.max(20, scheduling.workingHours.endHour),
        ),
        ...reservedIndices,
      ])];
      const dayRefs = allDayIndices.map((idx) =>
        db.doc(`technicians/${partnerId}/busySlots/${buildSlotDocId(dateKey, idx)}`),
      );
      const [techSnap, ...daySnaps] = await tx.getAll(techRef, ...dayRefs);
      const techData = techSnap.exists ? (techSnap.data() as Record<string, unknown>) : undefined;
      const partnerWin = resolveTechnicianWorkingWindowMin(techData, scheduling.workingHours);
      if (startMin < partnerWin.startMin || endMin > partnerWin.endMin) {
        throw Object.assign(
          new Error("The requested return slot falls outside partner working hours."),
          { status: 409 },
        );
      }

      const rowByIndex = new Map<number, Record<string, unknown> | undefined>();
      const dayRows: Array<Record<string, unknown> | undefined> = [];
      for (let i = 0; i < allDayIndices.length; i++) {
        const snapRow = daySnaps[i];
        const row = snapRow.exists ? (snapRow.data() as Record<string, unknown>) : undefined;
        rowByIndex.set(allDayIndices[i], row);
        dayRows.push(row);
      }

      if (
        scheduling.maximumDailyBookings > 0 &&
        countDistinctDailyBookingsFromRows(dayRows, bookingId) >= scheduling.maximumDailyBookings
      ) {
        throw Object.assign(
          new Error("Partner has reached maximum daily booking capacity on that date."),
          { status: 409 },
        );
      }

      for (const row of dayRows) {
        if (
          doesBusySlotBlockWindow(
            row,
            bookingId,
            startMin,
            endMin,
            scheduling.travelBufferMinutes,
            scheduling.travelBufferMinutes,
          )
        ) {
          throw Object.assign(
            new Error("The requested return slot overlaps an existing booking. Ask partner to select another slot."),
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
        expectedReturnStartMin: startMin,
        expectedReturnEndMin: endMin,
        expectedReturnSlotLabel: slotLabel,
        pausedAt: nowIso,
        status: "Paused",
      };

      const prevHistory = Array.isArray(booking.pauseHistory) ? [...booking.pauseHistory] : [];
      prevHistory.push(pauseEntry);

      for (const idx of reservedIndices) {
        const ref = db.doc(`technicians/${partnerId}/busySlots/${buildSlotDocId(dateKey, idx)}`);
        tx.set(
          ref,
          buildBusySlotPayload({
            dateKey,
            slotIndex: idx,
            slotLabel: idx === slotIndex ? slotLabel : slotLabelFromIndex(idx),
            bookingId,
            existingRow: rowByIndex.get(idx),
            startMin,
            endMin,
            durationMinutes: endMin - startMin,
            bufferMinutes: scheduling.travelBufferMinutes,
            reason: "paused_return",
            createdAt: FieldValue.serverTimestamp(),
          }),
        );
      }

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
      const eventType = decision === "approve" ? "job_pause_approved" : "job_pause_rejected";
      await sendBookingNotification({
        eventType,
        bookingId,
        customerId: String(bookingSnapshotData.customerId || ""),
        technicianId: String(bookingSnapshotData.technicianId || ""),
        serviceName: String(bookingSnapshotData.serviceName || ""),
        bookingCode: String(bookingSnapshotData.bookingCode || ""),
        audience: "technician",
        force: true,
      }).catch(() => undefined);
      const { notifyAdmins } = await import("@/lib/notifications/admin-notify");
      await notifyAdmins({
        eventType,
        category: "booking",
        title: `Pause ${decision === "approve" ? "Approved" : "Rejected"} (${String(bookingSnapshotData.bookingCode || bookingId.slice(0, 8))})`,
        body: `Customer ${decision === "approve" ? "approved" : "rejected"} pause request for ${String(bookingSnapshotData.serviceName || "booking")}.`,
        bookingId,
        customerId: String(bookingSnapshotData.customerId || ""),
        technicianId: String(bookingSnapshotData.technicianId || ""),
        link: "/bookings",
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
