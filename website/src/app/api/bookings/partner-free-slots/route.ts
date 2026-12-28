import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { generateDurationSlots } from "@/lib/booking/slots";
import {
  getBusySlotDocumentId,
  isPastDateKey,
  partnerFreeForWindow,
  type BusySlotEntry,
} from "@/lib/booking/slot-allocation";
import { isTimeWindowPastIst } from "@/lib/booking/technician-slots";
import type { TechnicianDoc } from "@/lib/booking/types";
import { loadServerSchedulingSettings } from "@/lib/server/assignment/schedulingConfig";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function GET(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const { searchParams } = new URL(req.url);
    const date = String(searchParams.get("date") || "").trim();
    const bookingId = String(searchParams.get("bookingId") || "").trim();
    const requestedPartnerId = String(searchParams.get("partnerId") || "").trim();
    const durationParam = Number(searchParams.get("durationMinutes"));

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return jsonWithCors(req, { error: "Valid YYYY-MM-DD date is required." }, { status: 400 });
    }

    if (isPastDateKey(date)) {
      return jsonWithCors(req, { ok: true, date, slots: [] });
    }

    const db = getAdminDb();
    let partnerId = caller.uid;
    let bookingDuration = 60;
    if (bookingId) {
      const bSnap = await db.doc(`bookings/${bookingId}`).get();
      const bData = bSnap.data();
      if (bSnap.exists && bData) {
        const techId = String(bData.technicianId || "").trim();
        const customerId = String(bData.customerId || "").trim();
        const authorizedForBooking =
          caller.role === "admin" ||
          caller.role === "internal" ||
          techId === caller.uid ||
          customerId === caller.uid;
        if (!authorizedForBooking) {
          return jsonWithCors(req, { error: "Forbidden" }, { status: 403 });
        }
        const bDur = Number(bData.durationMinutes);
        if (Number.isFinite(bDur) && bDur > 0) bookingDuration = bDur;
        if (techId && (techId === caller.uid || caller.role === "admin")) {
          partnerId = techId;
        }
      }
    }
    if (caller.role === "admin" && requestedPartnerId) {
      partnerId = requestedPartnerId;
    }

    const durationMinutes =
      Number.isFinite(durationParam) && durationParam > 0
        ? Math.max(15, Math.min(480, Math.round(durationParam)))
        : bookingDuration;

    const [scheduling, techSnap, busySnap] = await Promise.all([
      loadServerSchedulingSettings(db),
      db.doc(`technicians/${partnerId}`).get(),
      db.collection(`technicians/${partnerId}/busySlots`).where("date", "==", date).get(),
    ]);

    const techDoc = techSnap.exists
      ? ({ id: techSnap.id, ...(techSnap.data() as Record<string, unknown>) } as TechnicianDoc)
      : null;

    const busyEntries: BusySlotEntry[] = busySnap.docs.map((docSnap) => ({
      id: docSnap.id,
      ...(docSnap.data() as Record<string, unknown>),
    }));

    const rollingSlots = generateDurationSlots(durationMinutes, {
      stepMinutes: scheduling.slotIntervalMinutes,
      workStartHour: scheduling.workingHours.startHour,
      workEndHour: scheduling.workingHours.endHour,
    });

    const freeSlots = rollingSlots
      .filter((slot) => {
        if (isTimeWindowPastIst(date, slot.startMin, Date.now(), scheduling.minAdvanceBookingMinutes)) return false;
        return partnerFreeForWindow(
          busyEntries,
          date,
          slot.touchedSlotIndices,
          slot.startMin,
          slot.endMin,
          bookingId || null,
          {
            reqBufferMinutes: scheduling.travelBufferMinutes,
            maximumDailyBookings: scheduling.maximumDailyBookings,
            tech: techDoc,
            workingHours: scheduling.workingHours,
          },
        );
      })
      .map((slot) => ({
        id: slot.id,
        slotIndex: slot.slotIndex,
        startMin: slot.startMin,
        endMin: slot.endMin,
        durationMinutes: slot.durationMinutes,
        touchedSlotIndices: slot.touchedSlotIndices,
        label: slot.label,
        shortLabel: slot.shortLabel,
        slotDocId: getBusySlotDocumentId(date, slot.slotIndex),
      }));

    return jsonWithCors(req, {
      ok: true,
      date,
      partnerId,
      durationMinutes,
      slots: freeSlots,
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Failed to load free return slots") },
      { status },
    );
  }
}
