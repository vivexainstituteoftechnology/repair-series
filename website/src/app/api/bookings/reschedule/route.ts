import { NextRequest } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { hasAdminRole, requireApiCaller } from "@/lib/server/auth";
import { isPastDateKey, isSlotPast, resolveBookingSlot } from "@/lib/booking/slots";
import {
  scheduledAtFromMinutesIst,
  slotLabelFromIndex,
} from "@/lib/booking/technician-slots";
import {
  evaluateReschedule,
  slotStartMsFromBooking,
} from "@/lib/booking/cancellationPolicy";
import { assignPartner } from "@/lib/server/assignment/assignPartner";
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
      dateKey?: string;
      slotId?: string;
      slotIndex?: number;
      startMin?: number;
      endMin?: number;
      durationMinutes?: number;
      reservedSlotIndices?: number[];
    };

    const bookingId = String(body.bookingId || "").trim();
    const dateKey = String(body.dateKey || "").trim();
    if (!bookingId || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      return jsonWithCors(req, { error: "Missing bookingId or valid dateKey" }, { status: 400 });
    }

    const slot = resolveBookingSlot(body.slotId, body.slotIndex);
    if (!slot) {
      return jsonWithCors(req, { error: "Invalid time slot selected." }, { status: 400 });
    }
    if (isPastDateKey(dateKey)) {
      return jsonWithCors(req, { error: "Cannot reschedule to a past date." }, { status: 400 });
    }
    if (isSlotPast(dateKey, slot)) {
      return jsonWithCors(
        req,
        { error: "This time slot has already passed. Please choose a future slot." },
        { status: 400 },
      );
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
    if (!["New", "Assigned", "pending"].includes(status)) {
      return jsonWithCors(
        req,
        { error: "Only upcoming bookings can be rescheduled." },
        { status: 409 },
      );
    }

    const gate = evaluateReschedule({ slotStartMs: slotStartMsFromBooking(data) });
    if (!gate.allowed && !isAdmin) {
      return jsonWithCors(
        req,
        {
          error:
            gate.reason === "AT_SLOT"
              ? "Reschedule is not available at the booking time."
              : "Reschedule is only allowed until 2 hours before the slot.",
        },
        { status: 400 },
      );
    }

    const addr = (data.address || {}) as { lat?: number; lng?: number };
    const userLat = Number(addr.lat);
    const userLng = Number(addr.lng);
    const startMin = body.startMin ?? slot.startMin ?? slot.startHour * 60;
    const dur =
      (body.durationMinutes ?? slot.durationMinutes ?? Number(data.durationMinutes)) || 60;
    const endMin = body.endMin ?? slot.endMin ?? startMin + dur;
    const reservedSlotIndices =
      Array.isArray(body.reservedSlotIndices) && body.reservedSlotIndices.length > 0
        ? body.reservedSlotIndices.map(Number).filter((n) => Number.isFinite(n) && n >= 1)
        : slot.touchedSlotIndices?.length
          ? slot.touchedSlotIndices
          : [slot.slotIndex];

    const scheduledAtDate = scheduledAtFromMinutesIst(dateKey, startMin);
    if (Number.isNaN(scheduledAtDate.getTime())) {
      return jsonWithCors(req, { error: "Invalid booking date." }, { status: 400 });
    }

    const slotLabel = slot.label || slotLabelFromIndex(slot.slotIndex);
    const previousTechId = String(data.technicianId || "").trim();
    const categoryId = String(data.categoryId || data.serviceCategoryId || "").trim();
    const serviceTypeId = String(data.serviceTypeId || "").trim();
    const serviceCategoryId = String(data.serviceCategoryId || categoryId || "").trim();

    let assignedTechId = "";
    try {
      if (previousTechId && status === "Assigned") {
        try {
          const res = await assignPartner({
            bookingId,
            mode: "specific",
            caller: { uid: "internal", role: "internal" },
            technicianId: previousTechId,
            dateStr: dateKey,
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
          assignedTechId = String(res.technicianId || previousTechId);
        } catch (err) {
          if ((err as { code?: string }).code !== "ALL_TECHS_BUSY" || !categoryId) throw err;
          const res = await assignPartner({
            bookingId,
            mode: "nearest",
            caller: { uid: "internal", role: "internal" },
            dateStr: dateKey,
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
          assignedTechId = String(res.technicianId || "");
        }
      } else {
        if (!categoryId) {
          return jsonWithCors(req, { error: "Service not found for reschedule." }, { status: 400 });
        }
        const res = await assignPartner({
          bookingId,
          mode: "nearest",
          caller: { uid: "internal", role: "internal" },
          dateStr: dateKey,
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
        assignedTechId = String(res.technicianId || "");
      }
    } catch (e) {
      const code = String((e as { code?: string })?.code || "");
      if (
        code === "ALL_TECHS_BUSY" ||
        code === "PAST_SLOT" ||
        code === "OUTSIDE_WORKING_HOURS" ||
        code === "DAILY_CAPACITY_REACHED"
      ) {
        return jsonWithCors(
          req,
          { error: "This slot is no longer available. Please select another slot.", code },
          { status: 409 },
        );
      }
      if (code === "NO_ELIGIBLE_PARTNER") {
        return jsonWithCors(
          req,
          { error: "No partner is currently available for this slot.", code },
          { status: 422 },
        );
      }
      throw e;
    }

    await ref.update({
      scheduledAt: Timestamp.fromDate(scheduledAtDate),
      scheduleDateKey: dateKey,
      scheduleSlotIndex: slot.slotIndex,
      scheduledSlotDate: dateKey,
      scheduledSlotIndex: slot.slotIndex,
      scheduledSlotLabel: slotLabel,
      slotStartHour: Math.floor(startMin / 60),
      scheduledStartMin: startMin,
      scheduledEndMin: endMin,
      durationMinutes: dur,
      reservedSlotIndices,
      date: dateKey,
      time: slotLabel,
      slot: slotLabel,
      bookingDate: dateKey,
      updatedAt: FieldValue.serverTimestamp(),
      rescheduledAt: FieldValue.serverTimestamp(),
    });

    await sendBookingNotification({
      eventType: "rescheduled",
      bookingId,
      customerId: ownerId,
      technicianId: assignedTechId || previousTechId,
      serviceName: String(data.serviceName || ""),
      bookingCode: String(data.bookingCode || ""),
      audience: "both",
      force: true,
    }).catch(() => undefined);

    return jsonWithCors(req, { ok: true, bookingId, technicianId: assignedTechId || null });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not reschedule booking.") },
      { status },
    );
  }
}
