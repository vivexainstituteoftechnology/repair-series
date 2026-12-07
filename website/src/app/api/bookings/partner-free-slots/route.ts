import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { CUSTOMER_BOOKING_SLOTS } from "@/lib/booking/slots";
import { isPastDateKey, isSlotPastForDate } from "@/lib/booking/slot-allocation";
import { getBusySlotDocumentId } from "@/lib/booking/slot-allocation";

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

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return jsonWithCors(req, { error: "Valid YYYY-MM-DD date is required." }, { status: 400 });
    }

    if (isPastDateKey(date)) {
      return jsonWithCors(req, { ok: true, date, slots: [] });
    }

    const db = getAdminDb();
    let partnerId = caller.uid;
    if (caller.role === "admin" && requestedPartnerId) {
      partnerId = requestedPartnerId;
    } else if (bookingId) {
      const bSnap = await db.doc(`bookings/${bookingId}`).get();
      const bData = bSnap.data();
      if (bSnap.exists && bData) {
        const techId = String(bData.technicianId || "").trim();
        if (techId && (techId === caller.uid || caller.role === "admin")) {
          partnerId = techId;
        }
      }
    }

    const busySnap = await db
      .collection(`technicians/${partnerId}/busySlots`)
      .where("date", "==", date)
      .get();

    const busySlotSet = new Set<number>();
    busySnap.forEach((docSnap) => {
      const data = docSnap.data() || {};
      if (String(data.status || "").toLowerCase() === "busy") {
        const idx = Number(data.slotIndex);
        if (Number.isFinite(idx)) busySlotSet.add(idx);
      }
    });

    const freeSlots = CUSTOMER_BOOKING_SLOTS.filter((slot) => {
      if (busySlotSet.has(slot.slotIndex)) return false;
      if (isSlotPastForDate(date, slot.slotIndex)) return false;
      return true;
    }).map((slot) => ({
      slotIndex: slot.slotIndex,
      label: slot.label,
      shortLabel: slot.shortLabel,
      slotDocId: getBusySlotDocumentId(date, slot.slotIndex),
    }));

    return jsonWithCors(req, {
      ok: true,
      date,
      partnerId,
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
