/**
 * Hourly schedule grid — aligned with User App (`bookingSlots.js`).
 * Slot indices are **1-based** (1–12) matching `technicians/{id}/busySlots/{YYYY-MM-DD}_{slotIndex}`.
 * Slot 1 = 8:00–9:00 IST … slot 12 = 7:00–8:00 IST.
 */

export const TIMEZONE = "Asia/Kolkata";
export const SCHEDULE_SLOT_START_HOUR = 8;
/** User-app slot count (indices 1–12: 8:00 AM – 8:00 PM IST). */
export const BOOKING_SLOT_COUNT = 12;

/** 1-based index → local start hour (matches mobile `BOOKING_SLOT_START_HOUR_LOCAL`). */
export const BOOKING_SLOT_START_HOUR_BY_INDEX: Record<number, number> = {
  1: 8,
  2: 9,
  3: 10,
  4: 11,
  5: 12,
  6: 13,
  7: 14,
  8: 15,
  9: 16,
  10: 17,
  11: 18,
  12: 19,
};

/** Canonical labels written to Firestore (`scheduledSlotLabel`) — same as User App. */
export const BOOKING_SLOT_LABELS: readonly string[] = [
  "8:00 - 9:00",
  "9:00 - 10:00",
  "10:00 - 11:00",
  "11:00 - 12:00",
  "12:00 - 1:00",
  "1:00 - 2:00",
  "2:00 - 3:00",
  "3:00 - 4:00",
  "4:00 - 5:00",
  "5:00 - 6:00",
  "6:00 - 7:00",
  "7:00 - 8:00",
];

export type SlotDescriptor = {
  dateKey: string;
  slotIndex: number;
  slotDocId: string;
  slotLabel: string;
};

function partsFromDateInTz(date: Date, timeZone: string) {
  const dtf = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(
    dtf
      .formatToParts(date)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, p.value]),
  );
  return {
    y: Number(parts.year),
    m: Number(parts.month),
    d: Number(parts.day),
    h: Number(parts.hour),
    min: Number(parts.minute),
    sec: Number(parts.second),
  };
}

export function dateKeyFromIndiaParts(p: {
  y: number;
  m: number;
  d: number;
}): string {
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

export function getIndiaDateKeyForDate(date: Date): string {
  const p = partsFromDateInTz(date, TIMEZONE);
  return dateKeyFromIndiaParts(p);
}

/** Returns `{ dateKey, minutesOfDay, ... }` in Asia/Kolkata (`IST`). */
export function getIndiaNowParts(nowMs = Date.now()) {
  const p = partsFromDateInTz(new Date(nowMs), TIMEZONE);
  const hour = p.h === 24 ? 0 : p.h;
  return {
    ...p,
    h: hour,
    dateKey: dateKeyFromIndiaParts(p),
    minutesOfDay: hour * 60 + p.min,
  };
}

/**
 * Maps an hour of day (0–23) to a positive 1-based slot index.
 * Hours 8–23 map to 1–16 (preserving 1–10 for 8:00–18:00 IST); hours 0–7 map to 100–107.
 */
export function hourToSlotIndex(hour: number): number | null {
  const h = Math.floor(Number(hour));
  if (!Number.isFinite(h) || h < 0 || h > 23) return null;
  if (h >= SCHEDULE_SLOT_START_HOUR) {
    return h - SCHEDULE_SLOT_START_HOUR + 1;
  }
  return 100 + h;
}

/** Start hour for a 1-based slot index. */
export function slotStartHourFromIndex(slotIndex: number): number {
  const idx = Number(slotIndex);
  const mapped = BOOKING_SLOT_START_HOUR_BY_INDEX[idx];
  if (mapped != null) return mapped;
  if (Number.isInteger(idx) && idx >= 1 && idx <= 16) {
    return SCHEDULE_SLOT_START_HOUR + idx - 1;
  }
  if (Number.isInteger(idx) && idx >= 100 && idx <= 107) {
    return idx - 100;
  }
  return SCHEDULE_SLOT_START_HOUR;
}

function formatHour12Label(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00`;
}

export function slotLabelFromIndex(slotIndex: number): string {
  const idx = Number(slotIndex);
  if (idx >= 1 && idx <= BOOKING_SLOT_COUNT) {
    return BOOKING_SLOT_LABELS[idx - 1] ?? `slot-${idx}`;
  }
  const startH = slotStartHourFromIndex(idx);
  if (Number.isInteger(idx) && ((idx >= 1 && idx <= 16) || (idx >= 100 && idx <= 107))) {
    return `${formatHour12Label(startH)} - ${formatHour12Label(startH + 1)}`;
  }
  return `slot-${slotIndex}`;
}

export function buildSlotDocId(dateKey: string, slotIndex: number): string {
  return `${dateKey}_${Number(slotIndex)}`;
}

export function scheduledAtFromSlot(dateKey: string, startHour: number): Date {
  return new Date(
    `${dateKey}T${String(startHour).padStart(2, "0")}:00:00+05:30`,
  );
}

/** Exact IST Date for `(YYYY-MM-DD, startMin)` minutes from midnight. */
export function scheduledAtFromMinutesIst(
  dateKey: string,
  startMin: number,
): Date {
  const h = Math.floor(startMin / 60);
  const m = startMin % 60;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || h < 0 || h > 23 || m < 0 || m > 59) {
    return new Date(NaN);
  }
  return new Date(
    `${dateKey}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+05:30`,
  );
}

export function isTimeWindowPastIst(
  dateKey: string,
  startMin: number,
  nowMs = Date.now(),
  minAdvanceMinutes = 0,
): boolean {
  const key = String(dateKey ?? "").trim();
  const todayIst = getIndiaDateKeyForDate(new Date(nowMs));
  if (!key || key < todayIst) return true;
  if (key > todayIst) return false;
  const slotStart = scheduledAtFromMinutesIst(key, startMin);
  if (Number.isNaN(slotStart.getTime())) return true;
  const leadMs = Math.max(0, Number(minAdvanceMinutes) || 0) * 60_000;
  return leadMs > 0 ? slotStart.getTime() < nowMs + leadMs : slotStart.getTime() <= nowMs;
}

export function descriptorForSlot(
  dateKey: string,
  slotIndex: number,
): SlotDescriptor {
  return {
    dateKey,
    slotIndex: Number(slotIndex),
    slotDocId: buildSlotDocId(dateKey, slotIndex),
    slotLabel: slotLabelFromIndex(slotIndex),
  };
}

export function getSlotDescriptorsForBookingWindow(
  startDate: Date,
  durationMinutes: number,
): SlotDescriptor[] {
  const duration = Number(durationMinutes) > 0 ? Number(durationMinutes) : 60;
  const startMs = startDate.getTime();
  const endMs = startMs + duration * 60_000;
  const seen = new Set<string>();
  const out: SlotDescriptor[] = [];
  let curMs = startMs;
  while (curMs < endMs) {
    const p = partsFromDateInTz(new Date(curMs), TIMEZONE);
    const hour = p.h;
    const slotIndex = Object.entries(BOOKING_SLOT_START_HOUR_BY_INDEX).find(
      ([, h]) => h === hour,
    )?.[0];
    if (slotIndex != null) {
      const dateKey = dateKeyFromIndiaParts(p);
      const idx = Number(slotIndex);
      const slotDocId = buildSlotDocId(dateKey, idx);
      if (!seen.has(slotDocId)) {
        seen.add(slotDocId);
        out.push(descriptorForSlot(dateKey, idx));
      }
    }
    const offsetInHour = p.min * 60_000 + p.sec * 1000;
    curMs = curMs - offsetInHour + 3_600_000;
  }
  return out;
}

/**
 * Returns all 1-based hourly slot indices that intersect a [startMin, endMin) window
 * in minutes from midnight (e.g., 9:30–11:00 = [570, 660) → [2, 3]; 8:00–8:30 = [480, 510) → [1]).
 */
export function getSlotIndicesForTimeWindow(
  startMin: number,
  endMin: number,
): number[] {
  if (!Number.isFinite(startMin) || !Number.isFinite(endMin) || endMin <= startMin) {
    return [];
  }
  const indices: number[] = [];
  const firstHour = Math.max(0, Math.floor(startMin / 60));
  const lastHourExcl = Math.min(24, Math.ceil(endMin / 60));
  for (let h = firstHour; h < lastHourExcl; h++) {
    const hourStart = h * 60;
    const hourEnd = hourStart + 60;
    if (hourStart < endMin && startMin < hourEnd) {
      const idx = hourToSlotIndex(h);
      if (idx != null) indices.push(idx);
    }
  }
  return indices;
}

/** All hourly slot indices within a global working-hours range [startHour, endHour). */
export function getWorkingHourSlotIndices(
  workStartHour = SCHEDULE_SLOT_START_HOUR,
  workEndHour = 20,
): number[] {
  const s = Math.max(0, Math.min(23, Math.floor(workStartHour)));
  const e = Math.max(s + 1, Math.min(24, Math.ceil(workEndHour)));
  const indices: number[] = [];
  for (let h = s; h < e; h++) {
    const idx = hourToSlotIndex(h);
    if (idx != null) indices.push(idx);
  }
  return indices;
}

export function getSlotDescriptorsForMinutesWindow(
  dateKey: string,
  startMin: number,
  endMin: number,
): SlotDescriptor[] {
  return getSlotIndicesForTimeWindow(startMin, endMin).map((idx) =>
    descriptorForSlot(dateKey, idx),
  );
}
