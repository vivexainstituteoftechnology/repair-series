import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  type Firestore,
} from "firebase/firestore";
import { doBufferedWindowsConflict } from "@/lib/booking/scheduling";
import {
  slotStartHourFromIndex,
  type SlotDescriptor,
} from "@/lib/booking/technician-slots";

export async function verifyBusySlotsFree(
  db: Firestore,
  technicianId: string,
  descriptors: SlotDescriptor[],
  ignoreBookingId: string | null = null,
  windowOpts?: {
    startMin?: number;
    endMin?: number;
    travelBufferMinutes?: number;
  },
): Promise<{ ok: true } | { ok: false; message: string }> {
  const ignoreId = String(ignoreBookingId || "").trim();
  const reqStart = windowOpts?.startMin;
  const reqEnd = windowOpts?.endMin;
  const reqBuf = Math.max(0, Number(windowOpts?.travelBufferMinutes ?? 0) || 0);
  const hasReqWindow =
    reqStart != null && reqEnd != null && Number.isFinite(reqStart) && Number.isFinite(reqEnd);

  for (const d of descriptors) {
    const ref = doc(db, "technicians", technicianId, "busySlots", d.slotDocId);
    const snap = await getDoc(ref);
    if (!snap.exists()) continue;
    const data = snap.data() as Record<string, unknown>;
    if (String(data?.status || "").toLowerCase() !== "busy") continue;

    const windows = Array.isArray(data?.bookedWindows)
      ? (data.bookedWindows as Array<Record<string, unknown>>)
      : [];
    if (windows.length > 0 && hasReqWindow) {
      const blocked = windows.some((w) => {
        if (!w || typeof w !== "object") return false;
        const wBid = String(w.bookingId ?? "").trim();
        if (ignoreId && wBid === ignoreId) return false;
        const ws = Number(w.startMin);
        const we = Number(w.endMin);
        if (!Number.isFinite(ws) || !Number.isFinite(we)) return true;
        const wBuf =
          w.bufferMinutes != null && Number.isFinite(Number(w.bufferMinutes))
            ? Number(w.bufferMinutes)
            : reqBuf;
        return doBufferedWindowsConflict(reqStart, reqEnd, reqBuf, ws, we, wBuf);
      });
      if (blocked) {
        return { ok: false, message: `Slot ${d.slotLabel} overlaps an existing booking.` };
      }
      continue;
    }

    const bid = String(data.bookingId || "");
    if (ignoreId && bid && bid === ignoreId) continue;
    if (hasReqWindow && d.slotIndex) {
      const sStart = slotStartHourFromIndex(d.slotIndex) * 60;
      if (
        !doBufferedWindowsConflict(
          reqStart,
          reqEnd,
          reqBuf,
          sStart,
          sStart + 60,
          bid ? reqBuf : 0,
        )
      ) {
        continue;
      }
    }
    return { ok: false, message: `Slot ${d.slotLabel} is already busy.` };
  }
  return { ok: true };
}

export async function reserveBusySlotsForBooking(
  db: Firestore,
  technicianId: string,
  bookingId: string,
  descriptors: SlotDescriptor[],
  reason = "booking",
  windowOpts?: {
    startMin?: number;
    endMin?: number;
    durationMinutes?: number;
    travelBufferMinutes?: number;
  },
): Promise<void> {
  const bid = String(bookingId);
  const reqStart = windowOpts?.startMin;
  const reqEnd = windowOpts?.endMin;
  const reqBuf = Math.max(0, Number(windowOpts?.travelBufferMinutes ?? 0) || 0);
  const hasReqWindow =
    reqStart != null && reqEnd != null && Number.isFinite(reqStart) && Number.isFinite(reqEnd) && reqEnd > reqStart;

  await runTransaction(db, async (tx) => {
    const snaps = await Promise.all(
      descriptors.map((d) =>
        tx.get(doc(db, "technicians", technicianId, "busySlots", d.slotDocId)),
      ),
    );
    for (let i = 0; i < descriptors.length; i++) {
      const d = descriptors[i];
      const snap = snaps[i];
      if (!snap.exists()) continue;
      const data = snap.data() as Record<string, unknown>;
      if (String(data?.status || "").toLowerCase() !== "busy") continue;

      const windows = Array.isArray(data?.bookedWindows)
        ? (data.bookedWindows as Array<Record<string, unknown>>)
        : [];
      if (windows.length > 0 && hasReqWindow) {
        const conflict = windows.some((w) => {
          if (!w || typeof w !== "object") return false;
          const wBid = String(w.bookingId ?? "").trim();
          if (wBid === bid) return false;
          const ws = Number(w.startMin);
          const we = Number(w.endMin);
          if (!Number.isFinite(ws) || !Number.isFinite(we)) return true;
          const wBuf =
            w.bufferMinutes != null && Number.isFinite(Number(w.bufferMinutes))
              ? Number(w.bufferMinutes)
              : reqBuf;
          return doBufferedWindowsConflict(reqStart!, reqEnd!, reqBuf, ws, we, wBuf);
        });
        if (!conflict) continue;
        throw new Error(`Slot ${d.slotLabel} overlaps an existing booking.`);
      }

      const existing = String(data.bookingId || "");
      if (existing === bid) continue;
      throw new Error(`Slot ${d.slotLabel} is not available for this technician.`);
    }

    for (let i = 0; i < descriptors.length; i++) {
      const d = descriptors[i];
      const snap = snaps[i];
      const ref = doc(db, "technicians", technicianId, "busySlots", d.slotDocId);
      const existingData = snap.exists() ? (snap.data() as Record<string, unknown>) : undefined;
      const prevWindows = Array.isArray(existingData?.bookedWindows)
        ? (existingData!.bookedWindows as Array<Record<string, unknown>>)
            .filter((w) => String(w?.bookingId ?? "").trim() !== bid)
        : [];
      const nextWindows = hasReqWindow
        ? [
            ...prevWindows,
            {
              bookingId: bid,
              startMin: Number(reqStart),
              endMin: Number(reqEnd),
              ...(Number.isFinite(Number(windowOpts?.durationMinutes))
                ? { durationMinutes: Number(windowOpts?.durationMinutes) }
                : {}),
              ...(reqBuf > 0 ? { bufferMinutes: reqBuf } : {}),
            },
          ]
        : prevWindows;

      tx.set(ref, {
        date: d.dateKey,
        slot: d.slotLabel,
        slotIndex: d.slotIndex,
        status: "busy",
        reason,
        bookingId: bid,
        ...(nextWindows.length > 0 ? { bookedWindows: nextWindows } : {}),
        createdAt: serverTimestamp(),
      });
    }
  });
}
