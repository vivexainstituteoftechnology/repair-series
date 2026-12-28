"use client";

import { useCallback, useEffect, useState } from "react";
import { getAuthClient } from "@/lib/firebase/auth";
import { evaluateCallEligibility } from "@/lib/booking/callEligibility";
import type { BookingDoc } from "@/lib/booking/types";

let cachedOffsetMs = 0;
let lastSyncAtMs = 0;
let syncPromise: Promise<number> | null = null;

async function syncServerOffset(force = false): Promise<number> {
  if (!force && lastSyncAtMs > 0 && Date.now() - lastSyncAtMs < 60_000) {
    return cachedOffsetMs;
  }
  if (syncPromise) return syncPromise;
  syncPromise = (async () => {
    try {
      const before = Date.now();
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch("/api/server-time", { signal: ctrl.signal }).finally(() =>
        window.clearTimeout(timer),
      );
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { nowMs?: number };
        const after = Date.now();
        if (Number.isFinite(data.nowMs)) {
          const mid = Math.round((before + after) / 2);
          cachedOffsetMs = Number(data.nowMs) - mid;
          lastSyncAtMs = after;
        }
      }
    } catch {
      /* keep previous offset */
    } finally {
      syncPromise = null;
    }
    return cachedOffsetMs;
  })();
  return syncPromise;
}

export function getSyncedServerNowMs(): number {
  return Date.now() + cachedOffsetMs;
}

export type VerifiedCallResponse = {
  ok: boolean;
  eligible: boolean;
  reason: "ok" | "completed" | "cancelled" | "too_early" | "missing_time";
  unlockAtMs: number | null;
  unlockAtLabel: string | null;
  phone?: string;
  error?: string;
};

export async function fetchVerifiedCallEligibility(
  bookingId: string,
): Promise<VerifiedCallResponse> {
  const user = getAuthClient()?.currentUser;
  if (!user) {
    return {
      ok: false,
      eligible: false,
      reason: "missing_time",
      unlockAtMs: null,
      unlockAtLabel: null,
      error: "Please sign in to place a call.",
    };
  }
  const token = await user.getIdToken();
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 10_000);
  const res = await fetch(
    `/api/bookings/call-eligibility?bookingId=${encodeURIComponent(bookingId)}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: ctrl.signal,
    },
  ).finally(() => window.clearTimeout(timer));
  const data = (await res.json().catch(() => ({}))) as VerifiedCallResponse;
  if (!res.ok) {
    return {
      ok: false,
      eligible: false,
      reason: "missing_time",
      unlockAtMs: null,
      unlockAtLabel: null,
      error: data.error || "Could not verify call availability.",
    };
  }
  return data;
}

export function formatCustomerCallLockedMessage(unlockAtLabel: string | null, reason?: string): string {
  if (reason === "completed") {
    return "Calling is closed because this booking is completed.";
  }
  if (reason === "cancelled") {
    return "Calling is closed because this booking is cancelled.";
  }
  if (unlockAtLabel) {
    return `Calling unlocks 20 mins before your slot (at ${unlockAtLabel}). You can chat with your partner anytime.`;
  }
  return "Calling unlocks 20 mins before your scheduled slot. You can chat with your partner anytime.";
}

export function useServerCallGate(booking?: BookingDoc | Record<string, unknown> | null) {
  const [serverNowMs, setServerNowMs] = useState<number>(() => getSyncedServerNowMs());
  const [checkingCall, setCheckingCall] = useState(false);

  const eligibility = booking
    ? evaluateCallEligibility(booking as Record<string, unknown>, serverNowMs)
    : {
        eligible: false,
        reason: "missing_time" as const,
        scheduledStartMs: null,
        unlockAtMs: null,
        unlockAtLabel: null,
        serverNowMs,
        msUntilUnlock: 0,
      };

  useEffect(() => {
    let mounted = true;
    const refresh = async (force = false) => {
      await syncServerOffset(force);
      if (mounted) setServerNowMs(getSyncedServerNowMs());
    };
    void refresh(true);

    const interval = window.setInterval(() => {
      if (mounted) setServerNowMs(getSyncedServerNowMs());
    }, 15_000);

    const onFocus = () => {
      void refresh(true);
    };
    window.addEventListener("focus", onFocus);

    return () => {
      mounted = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  // Auto-unlock cleanly right at the -20 minute boundary without requiring a page reload
  useEffect(() => {
    if (eligibility.reason !== "too_early" || !eligibility.unlockAtMs) return;
    if (eligibility.unlockAtMs <= serverNowMs) return;
    const delay = Math.min(eligibility.unlockAtMs - serverNowMs + 250, 2_147_000_000);
    const timer = window.setTimeout(() => {
      setServerNowMs(getSyncedServerNowMs());
      void syncServerOffset(true).then(() => setServerNowMs(getSyncedServerNowMs()));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [eligibility.reason, eligibility.unlockAtMs, serverNowMs]);

  const placeVerifiedCall = useCallback(
    async (
      bookingId: string,
      onLocked: (message: string) => void,
    ): Promise<void> => {
      if (!bookingId || checkingCall) return;
      setCheckingCall(true);
      try {
        const res = await fetchVerifiedCallEligibility(bookingId);
        if (!res.ok) {
          onLocked(res.error || formatCustomerCallLockedMessage(eligibility.unlockAtLabel, eligibility.reason));
          return;
        }
        if (!res.eligible) {
          onLocked(formatCustomerCallLockedMessage(res.unlockAtLabel, res.reason));
          return;
        }
        if (!res.phone) {
          onLocked("Partner phone number is temporarily unavailable. Please use Chat.");
          return;
        }
        window.location.href = `tel:${String(res.phone).replace(/\s+/g, "")}`;
      } catch {
        onLocked(formatCustomerCallLockedMessage(eligibility.unlockAtLabel, eligibility.reason));
      } finally {
        setCheckingCall(false);
      }
    },
    [checkingCall, eligibility.unlockAtLabel, eligibility.reason],
  );

  return {
    ...eligibility,
    checkingCall,
    placeVerifiedCall,
  };
}
