export const MAX_HOLD_HOURS = 48;
export const MAX_HOLD_DURATION_MS = MAX_HOLD_HOURS * 60 * 60 * 1000;

function toMillis(val: unknown): number | null {
  if (!val) return null;
  if (typeof val === "number" && Number.isFinite(val) && val > 0) return val;
  if (typeof val === "string") {
    const ms = Date.parse(val);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  if (val instanceof Date && Number.isFinite(val.getTime())) return val.getTime();
  if (typeof val === "object") {
    const obj = val as { toMillis?: () => number; toDate?: () => Date; seconds?: number; _seconds?: number };
    if (typeof obj.toMillis === "function") {
      const ms = obj.toMillis();
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
    if (typeof obj.toDate === "function") {
      const ms = obj.toDate().getTime();
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
    const secs = Number(obj.seconds ?? obj._seconds);
    if (Number.isFinite(secs) && secs > 0) return secs * 1000;
  }
  return null;
}

/**
 * Returns the server timestamp (ms) when a booking became active/started/on-hold,
 * or null if the booking has NOT started yet (future scheduled) or is already closed.
 */
export function getActiveHoldStartMs(booking: Record<string, unknown>): number | null {
  const status = String(booking.status || "").toLowerCase().replace(/\s+/g, "");
  const lifecycle = String(booking.lifecycleStatus || "").toUpperCase();

  if (
    status === "completed" ||
    status === "cancelled" ||
    status === "canceled" ||
    status === "visitonly" ||
    lifecycle === "COMPLETED" ||
    lifecycle === "CANCELLED" ||
    lifecycle === "VISIT_ONLY"
  ) {
    return null;
  }

  const isStartedOrPaused =
    status === "inprogress" ||
    status === "started" ||
    status === "paused" ||
    lifecycle === "JOB_STARTED" ||
    lifecycle === "DIAGNOSIS" ||
    lifecycle === "ADDITIONAL_APPROVAL" ||
    lifecycle === "WORK_IN_PROGRESS" ||
    lifecycle === "JOB_PAUSE_REQUESTED" ||
    lifecycle === "JOB_PAUSED" ||
    lifecycle === "WORK_COMPLETED" ||
    lifecycle === "PAYMENT_PENDING";

  if (!isStartedOrPaused) {
    return null;
  }

  const currentPause = booking.currentPause as Record<string, unknown> | undefined;
  return (
    toMillis(booking.jobStartedAt) ??
    toMillis(currentPause?.pausedAt) ??
    toMillis(booking.pausedAt) ??
    toMillis(booking.updatedAt) ??
    toMillis(booking.createdAt)
  );
}

export function isHoldPolicyExceptionActive(
  booking: Record<string, unknown>,
  serverNowMs = Date.now(),
): boolean {
  if (booking.holdPolicyOverride === true) return true;
  const untilMs = toMillis(booking.holdPolicyExceptionUntil);
  return untilMs != null && untilMs > serverNowMs;
}

export interface OverdueHoldBookingInfo {
  id: string;
  bookingCode: string;
  serviceName: string;
  status: string;
  holdStartedAtMs: number;
  holdHours: number;
}

export function evaluateBookingOverdueHold(
  bookingId: string,
  booking: Record<string, unknown>,
  serverNowMs = Date.now(),
): OverdueHoldBookingInfo | null {
  if (isHoldPolicyExceptionActive(booking, serverNowMs)) return null;
  const startMs = getActiveHoldStartMs(booking);
  if (startMs == null) return null;
  const elapsedMs = serverNowMs - startMs;
  if (elapsedMs <= MAX_HOLD_DURATION_MS) return null;

  return {
    id: bookingId,
    bookingCode: String(booking.bookingCode || bookingId.slice(0, 8).toUpperCase()),
    serviceName: String(booking.serviceName || "Service"),
    status: String(booking.status || "InProgress"),
    holdStartedAtMs: startMs,
    holdHours: Math.floor(elapsedMs / (60 * 60 * 1000)),
  };
}
