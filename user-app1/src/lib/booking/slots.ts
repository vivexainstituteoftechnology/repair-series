import { addDays, format } from "date-fns";
import {
  formatLocalDateKey,
  isPastDateKey as isPastDateKeyLocal,
  isSlotPastForDate,
} from "@/lib/booking/slot-allocation";
import {
  DEFAULT_ROLLING_SLOT_STEP_MINUTES,
  DEFAULT_WORKING_HOURS,
  MIN_ADVANCE_BOOKING_MINUTES,
} from "@/lib/booking/scheduling";
import {
  getSlotIndicesForTimeWindow,
  isTimeWindowPastIst,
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

export type GenerateDurationSlotsOptions = {
  stepMinutes?: number;
  workStartHour?: number;
  workEndHour?: number;
};

/**
 * Generates rolling slots in 15-minute starting increments within working hours
 * while keeping the actual service duration unchanged.
 * - 30 min → 8:00–8:30, 8:15–8:45, 8:30–9:00, 8:45–9:15, …
 * - 60 min → 8:00–9:00, 8:15–9:15, 8:30–9:30, 8:45–9:45, 9:00–10:00, …
 * - 90 min → 8:00–9:30, 8:15–9:45, 8:30–10:00, …
 */
export function generateDurationSlots(
  durationMinutes = 60,
  options?: GenerateDurationSlotsOptions,
): DynamicSlotOption[] {
  const rawDur = Number(durationMinutes);
  const rounded =
    Number.isFinite(rawDur) && rawDur > 0
      ? Math.max(15, Math.min(480, Math.round(rawDur / 15) * 15))
      : 60;

  const rawStep = Number(options?.stepMinutes);
  const step =
    Number.isFinite(rawStep) && rawStep >= 15 && rawStep <= 60
      ? Math.round(rawStep)
      : DEFAULT_ROLLING_SLOT_STEP_MINUTES;

  const rawStartHour = Number(options?.workStartHour);
  const workStartHour =
    Number.isFinite(rawStartHour) && rawStartHour >= 0 && rawStartHour <= 22
      ? Math.round(rawStartHour)
      : DEFAULT_WORKING_HOURS.startHour;

  const rawEndHour = Number(options?.workEndHour);
  const workEndHour =
    Number.isFinite(rawEndHour) && rawEndHour > workStartHour && rawEndHour <= 24
      ? Math.round(rawEndHour)
      : Math.max(workStartHour + 1, DEFAULT_WORKING_HOURS.endHour);

  const dayStartMin = workStartHour * 60;
  const dayEndMin = workEndHour * 60;
  const out: DynamicSlotOption[] = [];
  for (let startMin = dayStartMin; startMin + rounded <= dayEndMin; startMin += step) {
    const endMin = startMin + rounded;
    const touched = getSlotIndicesForTimeWindow(startMin, endMin);
    const primaryIndex = touched[0] ?? Math.max(1, Math.min(16, Math.floor(startMin / 60) - 7));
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
  minAdvanceMinutes = MIN_ADVANCE_BOOKING_MINUTES,
): boolean {
  return isTimeWindowPastIst(dateStr, startMin, now.getTime(), minAdvanceMinutes);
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

/** Resolve slot from draft/UI — supports rolling `m{startMin}_d{dur}` IDs and numeric slot indices. */
export function resolveBookingSlot(
  slotId?: string | null,
  slotIndex?: number | null,
  options?: GenerateDurationSlotsOptions,
): BookingSlotDef | undefined {
  const id = String(slotId ?? "").trim();
  const dynMatch = /^m(\d+)_d(\d+)$/.exec(id);
  if (dynMatch) {
    const startMin = Number(dynMatch[1]);
    const dur = Number(dynMatch[2]);
    const hit = generateDurationSlots(dur, options).find((s) => s.id === id);
    if (hit) return hit;
    if (
      Number.isFinite(startMin) &&
      Number.isFinite(dur) &&
      startMin >= 0 &&
      dur >= 15 &&
      startMin + dur <= 1440
    ) {
      const endMin = startMin + dur;
      const touched = getSlotIndicesForTimeWindow(startMin, endMin);
      const primaryIndex = touched[0] ?? 1;
      const label = formatMinuteRange(startMin, endMin);
      return {
        id,
        slotIndex: primaryIndex,
        startHour: Math.floor(startMin / 60),
        startMinute: startMin % 60,
        startMin,
        endMin,
        durationMinutes: dur,
        touchedSlotIndices: touched.length ? touched : [primaryIndex],
        label,
        shortLabel: label,
      };
    }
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

export function formatSlotStartTime(startMin: number): string {
  const mins = Math.max(0, Math.round(startMin));
  const h24 = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export type SlotPeriodKey = "morning" | "afternoon" | "evening";

export function groupSlotsByTimeOfDay<T extends BookingSlotDef>(
  slots: T[],
): Array<{ key: SlotPeriodKey; label: string; slots: T[] }> {
  const buckets: Record<SlotPeriodKey, T[]> = {
    morning: [],
    afternoon: [],
    evening: [],
  };
  for (const s of slots) {
    const startMin =
      s.startMin != null && Number.isFinite(s.startMin)
        ? s.startMin
        : s.startHour * 60 + (s.startMinute ?? 0);
    if (startMin < 12 * 60) buckets.morning.push(s);
    else if (startMin < 16 * 60) buckets.afternoon.push(s);
    else buckets.evening.push(s);
  }
  const defs: Array<{ key: SlotPeriodKey; label: string }> = [
    { key: "morning", label: "Morning" },
    { key: "afternoon", label: "Afternoon" },
    { key: "evening", label: "Evening" },
  ];
  return defs
    .filter((d) => buckets[d.key].length > 0)
    .map((d) => ({ ...d, slots: buckets[d.key] }));
}

export function getSlotLabel(slotId: string, slotIndex?: number | null): string {
  const slot = resolveBookingSlot(slotId, slotIndex);
  return slot?.label ?? slotId;
}
