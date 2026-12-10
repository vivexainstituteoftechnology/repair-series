import type { FieldValue, Firestore } from "firebase-admin/firestore";
import {
  doBufferedWindowsConflict,
  doIntervalsOverlap,
} from "@/lib/booking/scheduling";
import {
  buildSlotDocId,
  slotStartHourFromIndex,
} from "@/lib/booking/technician-slots";

export type BookedWindow = {
  bookingId: string;
  startMin: number;
  endMin: number;
  durationMinutes?: number;
  bufferMinutes?: number;
};

export function isBusyStatus(row: Record<string, unknown> | undefined): boolean {
  return String(row?.status ?? "").toLowerCase() === "busy";
}

/** Busy slot owned by another booking blocks assignment; same booking may be re-locked. */
export function busySlotBlocksPartner(
  row: Record<string, unknown> | undefined,
  bookingId: string,
): boolean {
  if (!row || !isBusyStatus(row)) return false;
  const existing = String(row.bookingId ?? "").trim();
  if (!existing) return true;
  return existing !== String(bookingId || "").trim();
}

/**
 * Interval-aware busy check supporting rolling 15-min starts & variable durations within hourly busySlot docs.
 * Two non-overlapping bookings in the same hour (e.g. 8:00-8:30 and 8:30-9:00) do NOT block each other,
 * while overlapping intervals (newStart < existingEnd && newEnd > existingStart) + travel buffer or partner breaks DO block.
 */
export function doesBusySlotBlockWindow(
  row: Record<string, unknown> | undefined,
  bookingId: string,
  reqStartMin?: number,
  reqEndMin?: number,
  reqBufferMinutes = 0,
  defaultExistingBufferMinutes = 0,
): boolean {
  if (!row || !isBusyStatus(row)) return false;
  const bid = String(bookingId || "").trim();
  const windows = Array.isArray(row.bookedWindows)
    ? (row.bookedWindows as Array<Record<string, unknown>>)
    : [];

  if (
    windows.length > 0 &&
    reqStartMin != null &&
    reqEndMin != null &&
    Number.isFinite(reqStartMin) &&
    Number.isFinite(reqEndMin)
  ) {
    return windows.some((w) => {
      if (!w || typeof w !== "object") return false;
      const wBid = String(w.bookingId ?? "").trim();
      if (bid && wBid === bid) return false;
      const ws = Number(w.startMin);
      const we = Number(w.endMin);
      if (!Number.isFinite(ws) || !Number.isFinite(we)) return true;
      const wBuf =
        w.bufferMinutes != null && Number.isFinite(Number(w.bufferMinutes))
          ? Number(w.bufferMinutes)
          : defaultExistingBufferMinutes;
      return doBufferedWindowsConflict(
        reqStartMin,
        reqEndMin,
        reqBufferMinutes,
        ws,
        we,
        wBuf,
      );
    });
  }

  const existingBid = String(row.bookingId ?? "").trim();
  if (bid && existingBid === bid) return false;

  if (
    reqStartMin != null &&
    reqEndMin != null &&
    Number.isFinite(reqStartMin) &&
    Number.isFinite(reqEndMin)
  ) {
    const slotIdx = Number(row.slotIndex);
    if (Number.isFinite(slotIdx) && slotIdx >= 1) {
      const slotStart = slotStartHourFromIndex(slotIdx) * 60;
      const slotEnd = slotStart + 60;
      const isManualBlock =
        !existingBid &&
        (String(row.source ?? "") === "partner_calendar" ||
          String(row.reason ?? "") !== "booking");
      if (isManualBlock) {
        return doIntervalsOverlap(reqStartMin, reqEndMin, slotStart, slotEnd);
      }
      return doBufferedWindowsConflict(
        reqStartMin,
        reqEndMin,
        reqBufferMinutes,
        slotStart,
        slotEnd,
        defaultExistingBufferMinutes,
      );
    }
  }

  return busySlotBlocksPartner(row, bid);
}

/** Builds merged busySlots doc payload preserving non-overlapping sibling windows in the same hour. */
export function buildBusySlotPayload(params: {
  dateKey: string;
  slotIndex: number;
  slotLabel: string;
  bookingId: string;
  existingRow?: Record<string, unknown>;
  startMin?: number;
  endMin?: number;
  durationMinutes?: number;
  bufferMinutes?: number;
  reason?: string;
  createdAt: FieldValue;
}): Record<string, unknown> {
  const {
    dateKey,
    slotIndex,
    slotLabel,
    bookingId,
    existingRow,
    startMin,
    endMin,
    durationMinutes,
    bufferMinutes,
    reason = "booking",
    createdAt,
  } = params;
  const prevWindows = Array.isArray(existingRow?.bookedWindows)
    ? (existingRow!.bookedWindows as Array<Record<string, unknown>>)
        .map((w) => ({
          bookingId: String(w?.bookingId ?? "").trim(),
          startMin: Number(w?.startMin),
          endMin: Number(w?.endMin),
          ...(Number.isFinite(Number(w?.durationMinutes))
            ? { durationMinutes: Number(w?.durationMinutes) }
            : {}),
          ...(Number.isFinite(Number(w?.bufferMinutes)) && Number(w?.bufferMinutes) > 0
            ? { bufferMinutes: Number(w?.bufferMinutes) }
            : {}),
        }))
        .filter(
          (w) =>
            w.bookingId &&
            w.bookingId !== bookingId &&
            Number.isFinite(w.startMin) &&
            Number.isFinite(w.endMin),
        )
    : [];

  const hasWindow =
    startMin != null &&
    endMin != null &&
    Number.isFinite(startMin) &&
    Number.isFinite(endMin) &&
    endMin > startMin;

  const cleanBuffer =
    bufferMinutes != null && Number.isFinite(bufferMinutes) && bufferMinutes > 0
      ? Math.round(bufferMinutes)
      : 0;

  const nextWindows = hasWindow
    ? [
        ...prevWindows,
        {
          bookingId,
          startMin: Number(startMin),
          endMin: Number(endMin),
          ...(Number.isFinite(Number(durationMinutes))
            ? { durationMinutes: Number(durationMinutes) }
            : {}),
          ...(cleanBuffer > 0 ? { bufferMinutes: cleanBuffer } : {}),
        },
      ]
    : prevWindows;

  return {
    date: dateKey,
    slot: slotLabel,
    slotIndex,
    status: "busy",
    reason,
    bookingId,
    ...(nextWindows.length > 0 ? { bookedWindows: nextWindows } : {}),
    createdAt,
  };
}

/** Counts unique active booking IDs on a technician's busySlot rows for a single date. */
export function countDistinctDailyBookingsFromRows(
  rows: Array<Record<string, unknown> | undefined>,
  ignoreBookingId?: string | null,
): number {
  const ignoreId = String(ignoreBookingId ?? "").trim();
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row || !isBusyStatus(row)) continue;
    const windows = Array.isArray(row.bookedWindows)
      ? (row.bookedWindows as Array<Record<string, unknown>>)
      : [];
    if (windows.length > 0) {
      for (const w of windows) {
        const bid = String(w?.bookingId ?? "").trim();
        if (bid && bid !== ignoreId) ids.add(bid);
      }
      continue;
    }
    const bid = String(row.bookingId ?? "").trim();
    if (bid && bid !== ignoreId) ids.add(bid);
  }
  return ids.size;
}

/**
 * Transactionally releases `bookingId` from all affected technician busySlot docs
 * while preserving any sibling non-overlapping `bookedWindows`.
 */
export async function releaseBookingBusySlotsTransactional(
  db: Firestore,
  params: {
    technicianId: string;
    bookingId: string;
    dateStr?: string;
    slotIndices?: number[];
  },
): Promise<void> {
  const techId = String(params.technicianId || "").trim();
  const bookingId = String(params.bookingId || "").trim();
  const dateStr = String(params.dateStr || "").trim();
  if (!techId || !bookingId) return;

  const docIds = new Set<string>();
  if (dateStr) {
    for (const idx of params.slotIndices || []) {
      if (Number.isFinite(idx) && idx >= 1) {
        docIds.add(buildSlotDocId(dateStr, idx));
      }
    }
  }
  try {
    const snap = await db
      .collection(`technicians/${techId}/busySlots`)
      .where("bookingId", "==", bookingId)
      .get();
    snap.forEach((d) => docIds.add(d.id));
  } catch {
    /* fallback to explicit indices */
  }
  if (docIds.size === 0 && dateStr) {
    // Scan that day's docs if bookingId wasn't primary on a shared hour
    try {
      const daySnap = await db
        .collection(`technicians/${techId}/busySlots`)
        .where("date", "==", dateStr)
        .get();
      daySnap.forEach((d) => docIds.add(d.id));
    } catch {
      /* noop */
    }
  }
  if (docIds.size === 0) return;

  const refs = [...docIds].map((id) => db.doc(`technicians/${techId}/busySlots/${id}`));
  await db.runTransaction(async (tx) => {
    const snaps = await tx.getAll(...refs);
    for (let i = 0; i < refs.length; i++) {
      const snap = snaps[i];
      if (!snap.exists) continue;
      const res = releaseBookingFromBusySlotRow(
        snap.data() as Record<string, unknown>,
        bookingId,
      );
      if (res.action === "delete") {
        tx.delete(refs[i]);
      } else if (res.action === "update" && res.patch) {
        tx.update(refs[i], res.patch);
      }
    }
  });
}

/**
 * Computes remaining busySlot patch when releasing `bookingId`, or returns `null` if the
 * whole hourly lock doc should be deleted.
 */
export function releaseBookingFromBusySlotRow(
  row: Record<string, unknown> | undefined,
  bookingId: string,
): { action: "noop" | "delete" | "update"; patch?: Record<string, unknown> } {
  if (!row) return { action: "noop" };
  const bid = String(bookingId || "").trim();
  const prevWindows = Array.isArray(row.bookedWindows)
    ? (row.bookedWindows as Array<Record<string, unknown>>)
    : [];

  if (prevWindows.length > 0) {
    const remaining = prevWindows.filter((w) => String(w?.bookingId ?? "").trim() !== bid);
    if (remaining.length === prevWindows.length && String(row.bookingId ?? "").trim() !== bid) {
      return { action: "noop" };
    }
    if (remaining.length > 0) {
      const nextPrimary = String(remaining[0]?.bookingId ?? "").trim();
      return {
        action: "update",
        patch: {
          bookingId: nextPrimary,
          bookedWindows: remaining,
        },
      };
    }
    return { action: "delete" };
  }

  return String(row.bookingId ?? "").trim() === bid
    ? { action: "delete" }
    : { action: "noop" };
}
