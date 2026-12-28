export const CALL_UNLOCK_BEFORE_MINUTES = 20;
export const CALL_UNLOCK_BEFORE_MS = CALL_UNLOCK_BEFORE_MINUTES * 60 * 1000;

export function extractScheduledStartMs(booking: Record<string, unknown>): number | null {
  // 1. Explicit Firestore timestamp / Date / ISO scheduledAt
  const sa = booking.scheduledAt as { toMillis?: () => number; toDate?: () => Date; seconds?: number; _seconds?: number } | string | number | Date | undefined;
  if (sa) {
    if (sa instanceof Date) {
      if (Number.isFinite(sa.getTime())) return sa.getTime();
    } else if (typeof sa === "object") {
      if (typeof sa.toMillis === "function") {
        const ms = sa.toMillis();
        if (Number.isFinite(ms) && ms > 0) return ms;
      }
      if (typeof sa.toDate === "function") {
        const ms = sa.toDate().getTime();
        if (Number.isFinite(ms) && ms > 0) return ms;
      }
      const secs = Number(sa.seconds ?? sa._seconds);
      if (Number.isFinite(secs) && secs > 0) return secs * 1000;
    } else if (typeof sa === "number" && Number.isFinite(sa) && sa > 0) {
      return sa;
    } else if (typeof sa === "string") {
      const ms = Date.parse(sa);
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
  }

  // 2. Date key + startMin (IST)
  const dateKey = String(booking.scheduledSlotDate || booking.scheduleDateKey || booking.date || "").trim();
  const startMin = Number(booking.scheduledStartMin ?? booking.startMin);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && Number.isFinite(startMin) && startMin >= 0 && startMin < 1440) {
    const h = Math.floor(startMin / 60);
    const m = Math.round(startMin % 60);
    const iso = `${dateKey}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+05:30`;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms)) return ms;
  }

  // 3. Legacy dateTime
  const dt = booking.dateTime;
  if (typeof dt === "string") {
    const ms = Date.parse(dt);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }

  // 4. Date key + slotIndex (1 -> 08:00, ..., 12 -> 19:00 IST)
  const slotIdx = Number(booking.scheduledSlotIndex);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && Number.isFinite(slotIdx) && slotIdx >= 1 && slotIdx <= 16) {
    const h = 8 + Math.floor(slotIdx) - 1;
    const iso = `${dateKey}T${String(h).padStart(2, "0")}:00:00+05:30`;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms)) return ms;
  }

  return null;
}

export function formatIstTimeLabel(ms: number): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleTimeString();
  }
}

export function evaluateCallEligibility(
  booking: Record<string, unknown>,
  serverNowMs = Date.now(),
): {
  eligible: boolean;
  reason: "ok" | "completed" | "cancelled" | "too_early" | "missing_time";
  scheduledStartMs: number | null;
  unlockAtMs: number | null;
  unlockAtLabel: string | null;
  serverNowMs: number;
  msUntilUnlock: number;
} {
  const status = String(booking.status || "").toLowerCase().replace(/\s+/g, "");
  const lifecycle = String(booking.lifecycleStatus || "").toUpperCase();

  if (status === "completed" || status === "visitonly" || lifecycle === "COMPLETED" || lifecycle === "VISIT_ONLY") {
    return {
      eligible: false,
      reason: "completed",
      scheduledStartMs: null,
      unlockAtMs: null,
      unlockAtLabel: null,
      serverNowMs,
      msUntilUnlock: 0,
    };
  }
  if (status === "cancelled" || status === "canceled" || lifecycle === "CANCELLED") {
    return {
      eligible: false,
      reason: "cancelled",
      scheduledStartMs: null,
      unlockAtMs: null,
      unlockAtLabel: null,
      serverNowMs,
      msUntilUnlock: 0,
    };
  }

  const scheduledStartMs = extractScheduledStartMs(booking);
  if (scheduledStartMs == null) {
    // Fail closed when scheduled time is missing/malformed
    return {
      eligible: false,
      reason: "missing_time",
      scheduledStartMs: null,
      unlockAtMs: null,
      unlockAtLabel: null,
      serverNowMs,
      msUntilUnlock: 0,
    };
  }

  const unlockAtMs = scheduledStartMs - CALL_UNLOCK_BEFORE_MS;
  const unlockAtLabel = formatIstTimeLabel(unlockAtMs);
  const msUntilUnlock = Math.max(0, unlockAtMs - serverNowMs);
  if (serverNowMs < unlockAtMs) {
    return {
      eligible: false,
      reason: "too_early",
      scheduledStartMs,
      unlockAtMs,
      unlockAtLabel,
      serverNowMs,
      msUntilUnlock,
    };
  }

  return {
    eligible: true,
    reason: "ok",
    scheduledStartMs,
    unlockAtMs,
    unlockAtLabel,
    serverNowMs,
    msUntilUnlock: 0,
  };
}
