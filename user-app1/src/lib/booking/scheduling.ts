/**
 * Shared Repair Series scheduling rules & interval-overlap primitives.
 * Used across Website, User App, and backend assignment/dispatch routes.
 */

export const DEFAULT_ROLLING_SLOT_STEP_MINUTES = 15;
export const MIN_TRAVEL_BUFFER_MINUTES = 30;
export const MIN_ADVANCE_BOOKING_MINUTES = 30;

export type WorkingHoursConfig = {
  startHour: number;
  endHour: number;
};

export type SchedulingSettings = {
  travelBufferMinutes: number;
  minAdvanceBookingMinutes: number;
  slotIntervalMinutes: number;
  maximumDailyBookings: number;
  workingHours: WorkingHoursConfig;
};

export const DEFAULT_WORKING_HOURS: WorkingHoursConfig = {
  startHour: 8,
  endHour: 18,
};

export const DEFAULT_SCHEDULING_SETTINGS: SchedulingSettings = {
  travelBufferMinutes: MIN_TRAVEL_BUFFER_MINUTES,
  minAdvanceBookingMinutes: MIN_ADVANCE_BOOKING_MINUTES,
  slotIntervalMinutes: DEFAULT_ROLLING_SLOT_STEP_MINUTES,
  maximumDailyBookings: 0,
  workingHours: { ...DEFAULT_WORKING_HOURS },
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Normalizes Firestore `settings/scheduling` document safely.
 * Rolling 15-minute start increments remain enabled even if a legacy doc carries `slotIntervalMinutes: 60`.
 */
export function normalizeSchedulingSettings(
  raw?: Record<string, unknown> | null,
): SchedulingSettings {
  if (!raw || typeof raw !== "object") {
    return {
      ...DEFAULT_SCHEDULING_SETTINGS,
      workingHours: { ...DEFAULT_WORKING_HOURS },
    };
  }

  const wh = (raw.workingHours as Record<string, unknown> | undefined) || {};
  const startHour = clampInt(
    wh.startHour ?? raw.workStartHour,
    0,
    22,
    DEFAULT_WORKING_HOURS.startHour,
  );
  const rawEnd = clampInt(
    wh.endHour ?? raw.workEndHour,
    1,
    24,
    DEFAULT_WORKING_HOURS.endHour,
  );
  const endHour = Math.max(startHour + 1, rawEnd);

  const rawBuffer = Number(raw.travelBufferMinutes);
  const travelBufferMinutes =
    Number.isFinite(rawBuffer) && rawBuffer >= 0
      ? Math.max(MIN_TRAVEL_BUFFER_MINUTES, Math.min(240, Math.round(rawBuffer)))
      : MIN_TRAVEL_BUFFER_MINUTES;

  const rawAdvance = Number(raw.minAdvanceBookingMinutes);
  const minAdvanceBookingMinutes =
    Number.isFinite(rawAdvance) && rawAdvance >= 0
      ? Math.max(MIN_ADVANCE_BOOKING_MINUTES, Math.min(1440, Math.round(rawAdvance)))
      : MIN_ADVANCE_BOOKING_MINUTES;

  const rawCap = Number(raw.maximumDailyBookings);
  const maximumDailyBookings =
    Number.isFinite(rawCap) && rawCap > 0
      ? Math.min(50, Math.round(rawCap))
      : 0;

  return {
    travelBufferMinutes,
    minAdvanceBookingMinutes,
    slotIntervalMinutes: DEFAULT_ROLLING_SLOT_STEP_MINUTES,
    maximumDailyBookings,
    workingHours: { startHour, endHour },
  };
}

/** Canonical interval overlap check: newStart < existingEnd AND newEnd > existingStart. */
export function doIntervalsOverlap(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): boolean {
  return startA < endB && endA > startB;
}

/**
 * Buffer-aware interval overlap check.
 * When both buffers are 0, reduces strictly to `newStart < existingEnd && newEnd > existingStart`.
 */
export function doBufferedWindowsConflict(
  reqStartMin: number,
  reqEndMin: number,
  reqBufferMin: number,
  existingStartMin: number,
  existingEndMin: number,
  existingBufferMin: number,
): boolean {
  const rBuf = Math.max(0, Number(reqBufferMin) || 0);
  const eBuf = Math.max(0, Number(existingBufferMin) || 0);
  return reqStartMin < existingEndMin + eBuf && reqEndMin + rBuf > existingStartMin;
}

/**
 * Computes effective [startMin, endMin) working window for a technician,
 * intersecting global working hours with optional partner-specific working hours.
 */
export function resolveTechnicianWorkingWindowMin(
  tech?: Record<string, unknown> | null,
  globalHours: WorkingHoursConfig = DEFAULT_WORKING_HOURS,
): { startMin: number; endMin: number } {
  const gStart = Math.max(0, Math.min(23, Math.round(globalHours.startHour))) * 60;
  const gEnd = Math.max(gStart + 60, Math.min(24, Math.round(globalHours.endHour)) * 60);
  if (!tech || typeof tech !== "object") {
    return { startMin: gStart, endMin: gEnd };
  }

  const wh = tech.workingHours as Record<string, unknown> | undefined;
  let pStart: number | null = null;
  let pEnd: number | null = null;

  if (wh && typeof wh === "object") {
    if (wh.startMin != null && Number.isFinite(Number(wh.startMin))) {
      pStart = Math.max(0, Math.min(1440, Math.round(Number(wh.startMin))));
    } else if (wh.startHour != null && Number.isFinite(Number(wh.startHour))) {
      pStart = Math.max(0, Math.min(23, Math.round(Number(wh.startHour)))) * 60;
    }
    if (wh.endMin != null && Number.isFinite(Number(wh.endMin))) {
      pEnd = Math.max(0, Math.min(1440, Math.round(Number(wh.endMin))));
    } else if (wh.endHour != null && Number.isFinite(Number(wh.endHour))) {
      pEnd = Math.max(1, Math.min(24, Math.round(Number(wh.endHour)))) * 60;
    }
  } else {
    if (tech.workStartHour != null && Number.isFinite(Number(tech.workStartHour))) {
      pStart = Math.max(0, Math.min(23, Math.round(Number(tech.workStartHour)))) * 60;
    }
    if (tech.workEndHour != null && Number.isFinite(Number(tech.workEndHour))) {
      pEnd = Math.max(1, Math.min(24, Math.round(Number(tech.workEndHour)))) * 60;
    }
  }

  const startMin = pStart != null ? Math.max(gStart, pStart) : gStart;
  const endMin = pEnd != null ? Math.min(gEnd, pEnd) : gEnd;
  return { startMin, endMin };
}
