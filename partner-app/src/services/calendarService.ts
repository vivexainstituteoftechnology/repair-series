import { collection, onSnapshot } from "firebase/firestore";
import { db } from "./firebase";
import { PartnerApi } from "./apiClient";

export interface ScheduleSlotDef {
  slotIndex: number;
  label: string;
  shortLabel: string;
  startHour: number;
  isPeak: boolean;
}

/** Canonical 1-hour slots (indices 1..12: 8 AM – 8 PM IST) aligned with website & user-app checkout. */
export const PARTNER_DAY_SLOTS: ScheduleSlotDef[] = [
  { slotIndex: 1, label: "08:00 AM - 09:00 AM", shortLabel: "8-9 AM", startHour: 8, isPeak: false },
  { slotIndex: 2, label: "09:00 AM - 10:00 AM", shortLabel: "9-10 AM", startHour: 9, isPeak: true },
  { slotIndex: 3, label: "10:00 AM - 11:00 AM", shortLabel: "10-11 AM", startHour: 10, isPeak: true },
  { slotIndex: 4, label: "11:00 AM - 12:00 PM", shortLabel: "11-12 PM", startHour: 11, isPeak: true },
  { slotIndex: 5, label: "12:00 PM - 01:00 PM", shortLabel: "12-1 PM", startHour: 12, isPeak: false },
  { slotIndex: 6, label: "01:00 PM - 02:00 PM", shortLabel: "1-2 PM", startHour: 13, isPeak: false },
  { slotIndex: 7, label: "02:00 PM - 03:00 PM", shortLabel: "2-3 PM", startHour: 14, isPeak: true },
  { slotIndex: 8, label: "03:00 PM - 04:00 PM", shortLabel: "3-4 PM", startHour: 15, isPeak: true },
  { slotIndex: 9, label: "04:00 PM - 05:00 PM", shortLabel: "4-5 PM", startHour: 16, isPeak: true },
  { slotIndex: 10, label: "05:00 PM - 06:00 PM", shortLabel: "5-6 PM", startHour: 17, isPeak: false },
  { slotIndex: 11, label: "06:00 PM - 07:00 PM", shortLabel: "6-7 PM", startHour: 18, isPeak: true },
  { slotIndex: 12, label: "07:00 PM - 08:00 PM", shortLabel: "7-8 PM", startHour: 19, isPeak: false },
];

export interface BookedWindowRecord {
  bookingId?: string;
  startMin?: number;
  endMin?: number;
  durationMinutes?: number;
  bufferMinutes?: number;
}

export interface BusySlotRecord {
  id: string;
  date: string;
  slotIndex: number;
  status: string;
  bookingId?: string;
  bookedWindows?: BookedWindowRecord[];
  source?: string;
  reason?: string;
  durationHours?: number;
  exemptFromRank?: boolean;
  breakYear?: string;
}

export function hasCustomerBookingInSlot(record?: BusySlotRecord | null): boolean {
  if (!record) return false;
  if (Boolean(record.bookingId)) return true;
  return Array.isArray(record.bookedWindows) && record.bookedWindows.length > 0;
}

function fmtMinsShort(mins: number): string {
  const h24 = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function formatBookedWindowsSummary(record?: BusySlotRecord | null): string {
  const windows = Array.isArray(record?.bookedWindows) ? record!.bookedWindows! : [];
  const formatted = windows
    .filter((w) => Number.isFinite(Number(w?.startMin)) && Number.isFinite(Number(w?.endMin)))
    .map((w) => `${fmtMinsShort(Number(w.startMin))} - ${fmtMinsShort(Number(w.endMin))}`);
  return formatted.join(", ");
}

export function formatDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

export function buildSlotDocId(dateKey: string, slotIndex: number): string {
  return `${dateKey}_${slotIndex}`;
}

export function isDateInPast(dateKey: string, now = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || "").trim())) return true;
  return dateKey < formatDateKey(now);
}

export function isSlotInPast(
  dateKey: string,
  slotIndex: number,
  now = new Date(),
): boolean {
  if (isDateInPast(dateKey, now)) return true;
  const todayKey = formatDateKey(now);
  if (dateKey > todayKey) return false;
  const slotDef = PARTNER_DAY_SLOTS.find((s) => s.slotIndex === Number(slotIndex));
  if (!slotDef) return true;
  const [y, m, d] = dateKey.split("-").map(Number);
  const slotStart = new Date(y, (m || 1) - 1, d || 1, slotDef.startHour, 0, 0, 0);
  return slotStart.getTime() <= now.getTime();
}

export function isWeekendDateKey(dateKey: string): boolean {
  const day = parseDateKey(dateKey).getDay();
  return day === 0 || day === 6;
}

export function isPeakSlotIndex(slotIndex: number): boolean {
  return Boolean(PARTNER_DAY_SLOTS.find((s) => s.slotIndex === slotIndex)?.isPeak);
}

export function subscribePartnerBusySlots(
  partnerId: string,
  onChange: (recordsByDate: Record<string, Record<number, BusySlotRecord>>) => void,
) {
  if (!partnerId) {
    onChange({});
    return () => {};
  }

  return onSnapshot(
    collection(db, "technicians", partnerId, "busySlots"),
    (snap) => {
      const grouped: Record<string, Record<number, BusySlotRecord>> = {};
      snap.forEach((docSnap) => {
        const d = docSnap.data() || {};
        const status = String(d.status || "").toLowerCase();
        if (status && status !== "busy") return;

        let date = String(d.date || "").trim();
        let slotIndex = Number(d.slotIndex);

        if ((!date || !Number.isFinite(slotIndex)) && docSnap.id.includes("_")) {
          const [idDate, idSlot] = docSnap.id.split("_");
          if (!date) date = idDate;
          if (!Number.isFinite(slotIndex)) slotIndex = Number(idSlot);
        }

        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(slotIndex)) return;
        if (!grouped[date]) grouped[date] = {};
        grouped[date][slotIndex] = {
          id: docSnap.id,
          date,
          slotIndex,
          status: status || "busy",
          bookingId: d.bookingId ? String(d.bookingId) : undefined,
          bookedWindows: Array.isArray(d.bookedWindows)
            ? d.bookedWindows.map((w: any) => ({
                bookingId: w?.bookingId ? String(w.bookingId) : undefined,
                startMin: Number.isFinite(Number(w?.startMin)) ? Number(w.startMin) : undefined,
                endMin: Number.isFinite(Number(w?.endMin)) ? Number(w.endMin) : undefined,
                durationMinutes: Number.isFinite(Number(w?.durationMinutes))
                  ? Number(w.durationMinutes)
                  : undefined,
                bufferMinutes: Number.isFinite(Number(w?.bufferMinutes))
                  ? Number(w.bufferMinutes)
                  : undefined,
              }))
            : undefined,
          source: d.source ? String(d.source) : undefined,
          reason: d.reason ? String(d.reason) : undefined,
          durationHours:
            d.durationHours != null && Number.isFinite(Number(d.durationHours))
              ? Number(d.durationHours)
              : undefined,
          exemptFromRank: typeof d.exemptFromRank === "boolean" ? d.exemptFromRank : undefined,
          breakYear: d.breakYear ? String(d.breakYear) : undefined,
        };
      });
      onChange(grouped);
    },
    () => {
      onChange({});
    },
  );
}

export async function togglePartnerSlotAvailability(params: {
  partnerId: string;
  dateKey: string;
  slotIndex: number;
  makeAvailable: boolean;
  reason?: string;
}): Promise<{ ok: boolean; error?: string; code?: string }> {
  const { partnerId, dateKey, slotIndex, makeAvailable, reason } = params;
  if (!partnerId) return { ok: false, error: "Partner profile not ready." };

  if (isSlotInPast(dateKey, slotIndex)) {
    return {
      ok: false,
      code: "PAST_SLOT_LOCKED",
      error: "Past date/time slots cannot be modified.",
    };
  }

  try {
    await PartnerApi.updateCalendarSlot({
      partnerId,
      dateKey,
      slotIndex,
      makeAvailable,
      reason,
    });
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      code: err?.code,
      error: err?.message || "Could not update slot availability.",
    };
  }
}

export async function applyPartnerBreakRange(params: {
  partnerId: string;
  startDateKey: string;
  endDateKey: string;
  reason?: string;
}): Promise<{ ok: boolean; daysMarked: number; skippedBookedSlots: number; error?: string }> {
  const { partnerId, startDateKey, endDateKey, reason } = params;
  if (!partnerId) {
    return { ok: false, daysMarked: 0, skippedBookedSlots: 0, error: "Partner not signed in." };
  }

  if (isDateInPast(startDateKey) || isDateInPast(endDateKey)) {
    return {
      ok: false,
      daysMarked: 0,
      skippedBookedSlots: 0,
      error: "Breaks cannot be scheduled for past dates.",
    };
  }

  const start = parseDateKey(startDateKey);
  const end = parseDateKey(endDateKey);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return { ok: false, daysMarked: 0, skippedBookedSlots: 0, error: "Select a valid date range." };
  }

  const dayDiff = Math.round((end.getTime() - start.getTime()) / 86400_000) + 1;
  if (dayDiff > 14) {
    return {
      ok: false,
      daysMarked: 0,
      skippedBookedSlots: 0,
      error: "You can apply up to 14 consecutive break days at once.",
    };
  }

  try {
    const res = await PartnerApi.applyCalendarBreak({
      partnerId,
      startDateKey,
      endDateKey,
      reason,
    });
    return {
      ok: true,
      daysMarked: res.daysMarked,
      skippedBookedSlots: res.skippedBookedSlots,
    };
  } catch (err: any) {
    return {
      ok: false,
      daysMarked: 0,
      skippedBookedSlots: 0,
      error: err?.message || "Failed to apply scheduled break.",
    };
  }
}
