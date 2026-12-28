import { useEffect, useState } from "react";
import { Alert, AppState, Linking } from "react-native";
import { PartnerApi } from "../services/apiClient";
import { BookingDoc } from "../types/booking";

export const CALL_UNLOCK_BEFORE_MINUTES = 20;
export const CALL_UNLOCK_BEFORE_MS = CALL_UNLOCK_BEFORE_MINUTES * 60 * 1000;

let cachedServerOffsetMs = 0;
let lastSyncedAtMs = 0;
let syncInFlight: Promise<number> | null = null;

export async function syncServerTimeOffset(force = false): Promise<number> {
  if (!force && lastSyncedAtMs > 0 && Date.now() - lastSyncedAtMs < 60_000) {
    return cachedServerOffsetMs;
  }
  if (syncInFlight) return syncInFlight;
  syncInFlight = (async () => {
    try {
      const before = Date.now();
      const res = await PartnerApi.getServerTime();
      const after = Date.now();
      if (res && Number.isFinite(res.nowMs)) {
        const estimatedClientNow = Math.round((before + after) / 2);
        cachedServerOffsetMs = res.nowMs - estimatedClientNow;
        lastSyncedAtMs = after;
      }
    } catch {
      /* keep last known offset */
    } finally {
      syncInFlight = null;
    }
    return cachedServerOffsetMs;
  })();
  return syncInFlight;
}

export function getServerNowMs(): number {
  return Date.now() + cachedServerOffsetMs;
}

export function extractBookingStartMs(booking?: Partial<BookingDoc> | null): number | null {
  if (!booking) return null;
  const b = booking as Record<string, any>;

  const sa = b.scheduledAt;
  if (sa) {
    if (typeof sa === "object") {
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

  const dateKey = String(b.scheduledSlotDate || b.scheduleDateKey || b.date || "").trim();
  const startMin = Number(b.scheduledStartMin ?? b.startMin);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && Number.isFinite(startMin) && startMin >= 0 && startMin < 1440) {
    const h = Math.floor(startMin / 60);
    const m = Math.round(startMin % 60);
    const ms = Date.parse(`${dateKey}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+05:30`);
    if (Number.isFinite(ms)) return ms;
  }

  if (typeof b.dateTime === "string") {
    const ms = Date.parse(b.dateTime);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }

  const slotIdx = Number(b.scheduledSlotIndex);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && Number.isFinite(slotIdx) && slotIdx >= 1 && slotIdx <= 16) {
    const h = 8 + Math.floor(slotIdx) - 1;
    const ms = Date.parse(`${dateKey}T${String(h).padStart(2, "0")}:00:00+05:30`);
    if (Number.isFinite(ms)) return ms;
  }

  return null;
}

export function formatIstTime(ms: number): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
}

export interface CallEligibilityResult {
  eligible: boolean;
  reason: "ok" | "completed" | "cancelled" | "too_early" | "missing_time";
  scheduledStartMs: number | null;
  unlockAtMs: number | null;
  unlockAtLabel: string | null;
  msUntilUnlock: number;
}

export function evaluateCustomerCallEligibility(
  booking?: Partial<BookingDoc> | null,
  serverNowMs = getServerNowMs(),
): CallEligibilityResult {
  if (!booking) {
    return {
      eligible: false,
      reason: "missing_time",
      scheduledStartMs: null,
      unlockAtMs: null,
      unlockAtLabel: null,
      msUntilUnlock: 0,
    };
  }
  const st = String(booking.status || "").toLowerCase().replace(/\s+/g, "");
  const lc = String(booking.lifecycleStatus || "").toUpperCase();

  if (st === "completed" || st === "visitonly" || lc === "COMPLETED" || lc === "VISIT_ONLY") {
    return {
      eligible: false,
      reason: "completed",
      scheduledStartMs: null,
      unlockAtMs: null,
      unlockAtLabel: null,
      msUntilUnlock: 0,
    };
  }
  if (st === "cancelled" || st === "canceled" || lc === "CANCELLED") {
    return {
      eligible: false,
      reason: "cancelled",
      scheduledStartMs: null,
      unlockAtMs: null,
      unlockAtLabel: null,
      msUntilUnlock: 0,
    };
  }

  const startMs = extractBookingStartMs(booking);
  if (startMs == null) {
    // Fail closed when scheduled start time is missing or malformed
    return {
      eligible: false,
      reason: "missing_time",
      scheduledStartMs: null,
      unlockAtMs: null,
      unlockAtLabel: null,
      msUntilUnlock: 0,
    };
  }

  const unlockAtMs = startMs - CALL_UNLOCK_BEFORE_MS;
  const unlockAtLabel = formatIstTime(unlockAtMs);
  if (serverNowMs < unlockAtMs) {
    return {
      eligible: false,
      reason: "too_early",
      scheduledStartMs: startMs,
      unlockAtMs,
      unlockAtLabel,
      msUntilUnlock: Math.max(0, unlockAtMs - serverNowMs),
    };
  }

  return {
    eligible: true,
    reason: "ok",
    scheduledStartMs: startMs,
    unlockAtMs,
    unlockAtLabel,
    msUntilUnlock: 0,
  };
}

export function showCallLockedAlert(eligibility: CallEligibilityResult) {
  if (eligibility.reason === "completed") {
    Alert.alert("Call Unavailable", "Completed bookings ke liye customer calling available nahi hai.");
    return;
  }
  if (eligibility.reason === "cancelled") {
    Alert.alert("Call Unavailable", "Cancelled bookings ke liye customer calling available nahi hai.");
    return;
  }
  const timeSuffix = eligibility.unlockAtLabel
    ? `\n\nCalling unlocks at ${eligibility.unlockAtLabel} IST.`
    : "";
  Alert.alert(
    "Calling Locked",
    `Customer calling abhi available nahi hai. Aap customer ko booking start hone se 20 minutes pehle call kar sakte hain. You can chat with the customer anytime.${timeSuffix}`,
    [{ text: "OK" }],
  );
}

/**
 * Authoritative server-verified call trigger for Partner App.
 * Queries GET /api/bookings/call-eligibility and dials ONLY the server-returned phone number.
 */
export async function verifyAndDialCustomer(
  bookingId: string,
  localEligibility: CallEligibilityResult,
): Promise<void> {
  if (!localEligibility.eligible) {
    showCallLockedAlert(localEligibility);
    return;
  }
  try {
    const res = await PartnerApi.getCallEligibility(bookingId);
    if (!res.eligible) {
      showCallLockedAlert({
        eligible: false,
        reason: (res.reason as CallEligibilityResult["reason"]) || "too_early",
        scheduledStartMs: res.scheduledStartMs ?? null,
        unlockAtMs: res.unlockAtMs ?? null,
        unlockAtLabel: res.unlockAtLabel ?? null,
        msUntilUnlock: res.msUntilUnlock ?? 0,
      });
      return;
    }
    const cleanPhone = String(res.phone || "").replace(/\s+/g, "");
    if (!cleanPhone) {
      Alert.alert("Unavailable", "Customer phone number is unavailable right now. Please use Chat.");
      return;
    }
    await Linking.openURL(`tel:${cleanPhone}`);
  } catch {
    showCallLockedAlert(localEligibility);
  }
}

/**
 * Syncs authoritative server clock offset and re-ticks automatically
 * every 15s (and exactly when `nextUnlockMs` is reached if provided).
 */
export function useServerNow(nextUnlockMs?: number | null): number {
  const [serverNowMs, setServerNowMs] = useState<number>(() => getServerNowMs());

  useEffect(() => {
    let mounted = true;
    const refresh = async (force = false) => {
      await syncServerTimeOffset(force);
      if (mounted) setServerNowMs(getServerNowMs());
    };
    void refresh(true);

    const interval = setInterval(() => {
      if (mounted) setServerNowMs(getServerNowMs());
    }, 15_000);

    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refresh(true);
      }
    });

    return () => {
      mounted = false;
      clearInterval(interval);
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (!nextUnlockMs || nextUnlockMs <= serverNowMs) return;
    const delay = Math.min(nextUnlockMs - serverNowMs + 250, 2_147_000_000);
    const timer = setTimeout(() => {
      setServerNowMs(getServerNowMs());
      void syncServerTimeOffset(true).then(() => setServerNowMs(getServerNowMs()));
    }, delay);
    return () => clearTimeout(timer);
  }, [nextUnlockMs, serverNowMs]);

  return serverNowMs;
}
