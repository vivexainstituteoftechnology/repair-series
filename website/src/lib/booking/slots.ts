import { addDays, format } from "date-fns";
import {
  formatLocalDateKey,
  isPastDateKey as isPastDateKeyLocal,
  isSlotPastForDate,
} from "@/lib/booking/slot-allocation";
import {
  getSlotIndicesForTimeWindow,
  slotLabelFromIndex,
  slotStartHourFromIndex,
} from "@/lib/booking/technician-slots";

/** Customer-facing slots (8 AM – 6 PM IST). */
export type BookingSlotDef = {
  /** String id used in draft */
  id: string;
  slotIndex: number;
  startHour: number;
  startMinute?: number;
  startMin?: number;
  endMin?: number;
  durationMinutes?: number;
  touchedSlotIndices?: number[];
  label: string;
  shortLabel: string;
};

export type DynamicSlotOption = BookingSlotDef & {
  startMinute: number;
  startMin: number;
  endMin: number;
  durationMinutes: number;
  touchedSlotIndices: number[];
  availability?: "available" | "booked" | "past" | "unavailable";
};

function formatMinuteRange(startMin: number, endMin: number): string {
  const fmt = (mins: number) => {
    const h24 = Math.floor(mins / 60);
    const m = mins % 60;
    const suffix = h24 >= 12 ? "PM" : "AM";
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
  };
  const fmtNoMeridian = (mins: number) => {
    const h24 = Math.floor(mins / 60);
    const m = mins % 60;
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${String(m).padStart(2, "0")}`;
  };
  const sMeridian = startMin >= 720 ? "PM" : "AM";
  const eMeridian = endMin >= 720 ? "PM" : "AM";
  if (sMeridian === eMeridian) {
    return `${fmtNoMeridian(startMin)}–${fmt(endMin)}`;
  }
  return `${fmt(startMin)}–${fmt(endMin)}`;
}

/**
 * Generates duration-aware slots across 8:00 AM – 6:00 PM IST.
 * - 30 min → 8:00–8:30, 8:30–9:00, …
 * - 60 min → canonical 10 hourly slots (1..10)
 * - 90 min → 8:00–9:30, 9:30–11:00, …
 */
export function generateDurationSlots(durationMinutes = 60): DynamicSlotOption[] {
  const rawDur = Number(durationMinutes);
  const rounded =
    Number.isFinite(rawDur) && rawDur > 0
      ? Math.max(30, Math.min(480, Math.round(rawDur / 15) * 15))
      : 60;

  if (rounded === 60) {
    return CUSTOMER_BOOKING_SLOTS.map((s) => {
      const startMin = s.startHour * 60;
      const endMin = startMin + 60;
      return {
        ...s,
        startMinute: 0,
        startMin,
        endMin,
        durationMinutes: 60,
        touchedSlotIndices: [s.slotIndex],
      };
    });
  }

  const DAY_START_MIN = 8 * 60; // 480
  const DAY_END_MIN = 18 * 60; // 1080
  const out: DynamicSlotOption[] = [];
  for (let startMin = DAY_START_MIN; startMin + rounded <= DAY_END_MIN; startMin += rounded) {
    const endMin = startMin + rounded;
    const touched = getSlotIndicesForTimeWindow(startMin, endMin);
    const primaryIndex = touched[0] ?? Math.max(1, Math.min(10, Math.floor(startMin / 60) - 7));
    const startHour = Math.floor(startMin / 60);
    const startMinute = startMin % 60;
    const label = formatMinuteRange(startMin, endMin);
    out.push({
      id: `m${startMin}_d${rounded}`,
      slotIndex: primaryIndex,
      startHour,
      startMinute,
      startMin,
      endMin,
      durationMinutes: rounded,
      touchedSlotIndices: touched.length ? touched : [primaryIndex],
      label,
      shortLabel: label,
    });
  }
  return out;
}

export function isTimeWindowPastForDate(
  dateStr: string,
  startMin: number,
  now = new Date(),
): boolean {
  const parts = String(dateStr ?? "").trim().split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return true;
  const [y, m, d] = parts;
  const h = Math.floor(startMin / 60);
  const min = startMin % 60;
  const slotStart = new Date(y, m - 1, d, h, min, 0, 0);
  return slotStart.getTime() <= now.getTime();
}

function shortLabelFromCanonical(label: string): string {
  return label.replace(/:00/g, "").replace(" - ", "-");
}

/** Indices 1–10 → 8:00–9:00 through 5:00–6:00 (User App `BOOKING_DAY_SLOTS`). */
export const CUSTOMER_BOOKING_SLOTS: BookingSlotDef[] = Array.from(
  { length: 10 },
  (_, i) => {
    const slotIndex = i + 1;
    const startHour = slotStartHourFromIndex(slotIndex);
    const label = slotLabelFromIndex(slotIndex);
    return {
      id: String(slotIndex),
      slotIndex,
      startHour,
      label,
      shortLabel: shortLabelFromCanonical(label),
    };
  },
);

export type DateOption = {
  key: string;
  label: string;
};

export function getDateOptions(): DateOption[] {
  const today = new Date();
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i);
    const key = formatLocalDateKey(d);
    const label =
      i === 0 ? "Today" : i === 1 ? "Tomorrow" : format(d, "EEE, d MMM");
    return { key, label };
  });
}

export function formatDateKeyLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  return format(new Date(y, m - 1, d), "EEE, d MMM yyyy");
}

export function isSlotPast(dateKey: string, slot: BookingSlotDef): boolean {
  if (slot.startMin != null && Number.isFinite(slot.startMin)) {
    return isTimeWindowPastForDate(dateKey, slot.startMin);
  }
  return isSlotPastForDate(dateKey, slot.slotIndex);
}

export function isPastDateKey(dateKey: string, now = new Date()): boolean {
  return isPastDateKeyLocal(dateKey, now);
}

export function getSlotById(slotId: string): BookingSlotDef | undefined {
  return CUSTOMER_BOOKING_SLOTS.find((s) => s.id === slotId);
}

export function getSlotByIndex(slotIndex: number): BookingSlotDef | undefined {
  const idx = Number(slotIndex);
  if (!Number.isFinite(idx)) return undefined;
  return CUSTOMER_BOOKING_SLOTS.find((s) => s.slotIndex === idx);
}

/** Resolve slot from draft/UI — matches User App slotIndex 1–10. */
export function resolveBookingSlot(
  slotId?: string | null,
  slotIndex?: number | null,
): BookingSlotDef | undefined {
  const id = String(slotId ?? "").trim();
  const dynMatch = /^m(\d+)_d(\d+)$/.exec(id);
  if (dynMatch) {
    const dur = Number(dynMatch[2]);
    const hit = generateDurationSlots(dur).find((s) => s.id === id);
    if (hit) return hit;
  }
  if (slotIndex != null && Number.isFinite(Number(slotIndex))) {
    const byIndex = getSlotByIndex(Number(slotIndex));
    if (byIndex) return byIndex;
  }
  if (!id) return undefined;
  const byId = getSlotById(id);
  if (byId) return byId;
  const asNum = Number(id);
  if (Number.isFinite(asNum)) return getSlotByIndex(asNum);
  return CUSTOMER_BOOKING_SLOTS.find((s) => s.label === id);
}

export function getSlotLabel(slotId: string, slotIndex?: number | null): string {
  const slot = resolveBookingSlot(slotId, slotIndex);
  return slot?.label ?? slotId;
}
