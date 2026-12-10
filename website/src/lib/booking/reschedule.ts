import {
  doc,
  getDoc,
  serverTimestamp,
  Timestamp,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import { releaseBusySlotForBooking } from "@/lib/booking/allocation";
import {
  assignNearestPartnerForBooking,
  assignSpecificPartnerForBooking,
} from "@/lib/booking/assign-api";
import { getAuthClient } from "@/lib/firebase/auth";
import { isPastDateKey, isSlotPast, resolveBookingSlot } from "@/lib/booking/slots";
import { scheduledAtFromMinutesIst, slotLabelFromIndex } from "@/lib/booking/technician-slots";
import { getServiceCategoryId } from "@/lib/booking/slot-availability";
import { loadService } from "@/lib/services/helpers";
import { evaluateReschedule, slotStartMsFromBooking } from "@/lib/booking/cancellationPolicy";

function scheduledAtFromLocalSlot(
  dateKey: string,
  startHour: number,
  startMin?: number,
): Date {
  const parts = String(dateKey).trim().split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return new Date(NaN);
  }
  const [y, m, d] = parts;
  if (startMin != null && Number.isFinite(startMin) && startMin >= 0) {
    return new Date(y, m - 1, d, Math.floor(startMin / 60), startMin % 60, 0, 0);
  }
  return new Date(y, m - 1, d, startHour, 0, 0, 0);
}

/**
 * Reschedule a New/Assigned booking to a new date + slot.
 * Releases the previous busy slot and re-locks for the same technician when possible.
 */
export async function rescheduleBooking(
  db: Firestore,
  params: {
    bookingId: string;
    customerId: string;
    dateKey: string;
    slotId?: string;
    slotIndex?: number;
    startMin?: number;
    endMin?: number;
    durationMinutes?: number;
    reservedSlotIndices?: number[];
  },
): Promise<void> {
  const liveUser = getAuthClient()?.currentUser;
  if (!liveUser) {
    throw Object.assign(new Error("Sign in required"), { status: 401 });
  }
  const bookingId = String(params.bookingId || "").trim();
  const customerId = liveUser.uid;
  if (params.customerId && params.customerId !== customerId) {
    throw Object.assign(new Error("Not allowed"), { status: 403 });
  }
  if (!bookingId) throw new Error("Missing booking or customer.");

  const slot = resolveBookingSlot(params.slotId, params.slotIndex);
  if (!slot) throw new Error("Invalid time slot selected.");
  if (isPastDateKey(params.dateKey)) throw new Error("Cannot reschedule to a past date.");
  if (isSlotPast(params.dateKey, slot)) {
    throw new Error("This time slot has already passed. Please choose a future slot.");
  }

  const ref = doc(db, "bookings", bookingId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error("Booking not found.");
  const data = {
    id: snap.id,
    ...(snap.data() as Record<string, unknown>),
  } as Record<string, unknown> & { id: string };
  if (String(data.customerId ?? "") !== customerId) {
    throw new Error("Not allowed.");
  }

  const status = String(data.status ?? "").trim();
  if (!["New", "Assigned", "pending"].includes(status)) {
    throw new Error("Only upcoming bookings can be rescheduled.");
  }
  const gate = evaluateReschedule({ slotStartMs: slotStartMsFromBooking(data) });
  if (!gate.allowed) {
    throw new Error(
      gate.reason === "AT_SLOT"
        ? "Reschedule is not available at the booking time."
        : "Reschedule is only allowed until 2 hours before the slot.",
    );
  }

  const addr = (data.address || {}) as { lat?: number; lng?: number };
  const userLat = Number(addr.lat);
  const userLng = Number(addr.lng);

  const startMin = params.startMin ?? slot.startMin ?? slot.startHour * 60;
  const dur =
    (params.durationMinutes ?? slot.durationMinutes ?? Number(data.durationMinutes)) || 60;
  const endMin = params.endMin ?? slot.endMin ?? startMin + dur;
  const reservedSlotIndices =
    Array.isArray(params.reservedSlotIndices) && params.reservedSlotIndices.length > 0
      ? params.reservedSlotIndices
      : slot.touchedSlotIndices?.length
        ? slot.touchedSlotIndices
        : [slot.slotIndex];

  const istScheduled = scheduledAtFromMinutesIst(params.dateKey, startMin);
  const scheduledAtDate = !Number.isNaN(istScheduled.getTime())
    ? istScheduled
    : scheduledAtFromLocalSlot(params.dateKey, slot.startHour, startMin);
  if (Number.isNaN(scheduledAtDate.getTime())) {
    throw new Error("Invalid booking date.");
  }

  const slotLabel = slot.label || slotLabelFromIndex(slot.slotIndex);
  const previousTechId = String(data.technicianId || "").trim();
  const prevDateStr = String(
    data.scheduledSlotDate || data.scheduleDateKey || data.date || "",
  ).trim();
  const prevIndices = Array.isArray(data.reservedSlotIndices)
    ? (data.reservedSlotIndices as unknown[]).map(Number).filter((n) => Number.isFinite(n) && n >= 1)
    : data.scheduledSlotIndex != null && Number.isFinite(Number(data.scheduledSlotIndex))
      ? [Number(data.scheduledSlotIndex)]
      : [];

  let newlyAssignedTechId = "";
  try {
    const serviceId = String(data.serviceId || "").trim();
    const service = serviceId ? await loadService(db, serviceId) : null;
    const categoryId =
      String(data.categoryId || data.serviceCategoryId || "").trim() ||
      (service ? getServiceCategoryId(service) : "");
    const serviceTypeId = String(data.serviceTypeId || "").trim();
    const serviceCategoryId = String(data.serviceCategoryId || categoryId || "").trim();

    if (previousTechId && status === "Assigned") {
      try {
        const res = await assignSpecificPartnerForBooking({
          bookingId,
          technicianId: previousTechId,
          dateStr: params.dateKey,
          slotIndex: slot.slotIndex,
          slotLabel,
          reservedSlotIndices,
          startMin,
          endMin,
          durationMinutes: dur,
          categoryId: categoryId || undefined,
          serviceTypeId: serviceTypeId || undefined,
          serviceCategoryId: serviceCategoryId || undefined,
        });
        newlyAssignedTechId = String(res.technicianId || previousTechId).trim();
      } catch (e) {
        const err = e as Error & { code?: string };
        if (err.code !== "ALL_TECHS_BUSY") throw e;
        if (!categoryId) throw e;
        const res = await assignNearestPartnerForBooking({
          bookingId,
          dateStr: params.dateKey,
          slotIndex: slot.slotIndex,
          slotLabel,
          reservedSlotIndices,
          startMin,
          endMin,
          durationMinutes: dur,
          categoryId,
          serviceTypeId: serviceTypeId || undefined,
          serviceCategoryId: serviceCategoryId || undefined,
          userLat,
          userLng,
        });
        newlyAssignedTechId = String(res.technicianId || "").trim();
      }
    } else {
      if (!categoryId) {
        throw new Error("Service not found for reschedule.");
      }
      const res = await assignNearestPartnerForBooking({
        bookingId,
        dateStr: params.dateKey,
        slotIndex: slot.slotIndex,
        slotLabel,
        reservedSlotIndices,
        startMin,
        endMin,
        durationMinutes: dur,
        categoryId,
        serviceTypeId: serviceTypeId || undefined,
        serviceCategoryId: serviceCategoryId || undefined,
        userLat,
        userLng,
      });
      newlyAssignedTechId = String(res.technicianId || "").trim();
    }
  } catch (e) {
    const err = e as Error & { code?: string };
    if (
      err.code === "ALL_TECHS_BUSY" ||
      err.code === "PAST_SLOT" ||
      err.code === "OUTSIDE_WORKING_HOURS" ||
      err.code === "DAILY_CAPACITY_REACHED"
    ) {
      throw new Error(
        "This slot is no longer available. Please select another slot.",
      );
    }
    if (err.code === "ASSIGN_PERMISSION_DENIED" || err.code === "permission-denied") {
      throw new Error("Booking assignment permission denied");
    }
    if (err.code === "NO_ELIGIBLE_PARTNER") {
      throw new Error("No partner is currently available for this slot.");
    }
    throw e;
  }

  await updateDoc(ref, {
    scheduledAt: Timestamp.fromDate(scheduledAtDate),
    scheduleDateKey: params.dateKey,
    scheduleSlotIndex: Math.max(0, slot.slotIndex - 1),
    slotStartHour: Math.floor(startMin / 60),
    scheduledStartMin: startMin,
    scheduledEndMin: endMin,
    durationMinutes: dur,
    reservedSlotIndices,
    date: params.dateKey,
    time: slotLabel,
    slot: slotLabel,
    bookingDate: params.dateKey,
    updatedAt: serverTimestamp(),
    rescheduledAt: serverTimestamp(),
  });

  // Only clean up previous indices that do not collide with the newly locked slots on the same technician & date
  const isSameTechSameDate =
    Boolean(previousTechId) &&
    previousTechId === newlyAssignedTechId &&
    prevDateStr === params.dateKey;
  const nonOverlappingOldIndices = isSameTechSameDate
    ? prevIndices.filter((idx) => !reservedSlotIndices.includes(idx))
    : prevIndices;

  if (previousTechId && prevDateStr && nonOverlappingOldIndices.length > 0) {
    try {
      await releaseBusySlotForBooking(db, {
        id: data.id,
        technicianId: previousTechId,
        scheduledSlotDate: prevDateStr,
        scheduledSlotIndex: nonOverlappingOldIndices[0],
        reservedSlotIndices: nonOverlappingOldIndices,
      });
    } catch {
      /* server assignment already released old slots cleanly */
    }
  }

  // Send reschedule notifications to customer & partner (best-effort)
  try {
    const token = await liveUser.getIdToken().catch(() => null);
    if (token) {
      void fetch("/api/notifications/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          eventType: "rescheduled",
          bookingId,
          audience: "both",
          force: true,
        }),
      }).catch(() => undefined);
    }
  } catch {
    /* ignore */
  }
}
