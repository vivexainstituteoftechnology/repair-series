import type { FieldValue } from "firebase-admin/firestore";

export type BookedWindow = {
  bookingId: string;
  startMin: number;
  endMin: number;
  durationMinutes?: number;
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
 * Interval-aware busy check supporting 30/45/60/90+ minute slots within an hourly busySlot doc.
 * Two bookings in the same hour (e.g. 8:00-8:30 and 8:30-9:00) do NOT block each other,
 * while overlapping intervals or full-hour partner breaks DO block.
 */
export function doesBusySlotBlockWindow(
  row: Record<string, unknown> | undefined,
  bookingId: string,
  reqStartMin?: number,
  reqEndMin?: number,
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
      return ws < reqEndMin && reqStartMin < we;
    });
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
        },
      ]
    : prevWindows;

  return {
    date: dateKey,
    slot: slotLabel,
    slotIndex,
    status: "busy",
    reason: "booking",
    bookingId,
    ...(nextWindows.length > 0 ? { bookedWindows: nextWindows } : {}),
    createdAt,
  };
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
