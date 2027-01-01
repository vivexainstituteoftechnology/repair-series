"use client";

import { useEffect, useRef, useState } from "react";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { MessageSquareHeart, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { getDb } from "@/lib/firebase/firestore";
import { useRegisterOverlay } from "@/lib/navigation/overlay-stack";

const DEFAULT_FORM_URL = "https://forms.gle/VJU5mk8V69bfe4yv7";
const DEFAULT_DELAY_MINUTES = 3;
const MAX_BOOKING_AGE_MS = 24 * 60 * 60 * 1000;

type FeedbackConfig = {
  enabled: boolean;
  formUrl: string;
  delayMinutes: number;
};

function toMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof (raw as { toMillis?: () => number }).toMillis === "function") {
    try {
      return (raw as { toMillis: () => number }).toMillis();
    } catch {
      return 0;
    }
  }
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === "number") return raw;
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function PostBookingFeedbackModal() {
  const { user } = useAuth();
  const [config, setConfig] = useState<FeedbackConfig | null>(null);
  const [latestBooking, setLatestBooking] = useState<{
    id: string;
    createdAtMs: number;
    feedbackPushSentAt?: unknown;
  } | null>(null);
  const [open, setOpen] = useState(false);
  const [activeFormUrl, setActiveFormUrl] = useState(DEFAULT_FORM_URL);
  const timerRef = useRef<number | null>(null);

  useRegisterOverlay(open, () => setOpen(false));

  // Subscribe to Admin-controlled feedback config in settings/app
  useEffect(() => {
    const db = getDb();
    if (!db) return;
    const unsub = onSnapshot(
      doc(db, "settings", "app"),
      (snap) => {
        const raw = snap.exists() ? snap.data()?.postBookingFeedback : null;
        if (raw && typeof raw === "object") {
          const cfg = raw as Record<string, unknown>;
          const d = Number(cfg.delayMinutes);
          setConfig({
            enabled: cfg.enabled !== false,
            formUrl: String(cfg.formUrl || DEFAULT_FORM_URL).trim() || DEFAULT_FORM_URL,
            delayMinutes:
              Number.isFinite(d) && d >= 1 && d <= 60 ? Math.round(d) : DEFAULT_DELAY_MINUTES,
          });
        } else {
          setConfig({
            enabled: true,
            formUrl: DEFAULT_FORM_URL,
            delayMinutes: DEFAULT_DELAY_MINUTES,
          });
        }
      },
      () => undefined,
    );
    return unsub;
  }, []);

  // Subscribe to the signed-in customer's recent bookings (no composite index required)
  useEffect(() => {
    if (!user?.uid) {
      queueMicrotask(() => setLatestBooking(null));
      return;
    }
    const db = getDb();
    if (!db) return;

    const q = query(
      collection(db, "bookings"),
      where("customerId", "==", user.uid),
      limit(20),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          setLatestBooking(null);
          return;
        }
        let newest: { id: string; createdAtMs: number; feedbackPushSentAt?: unknown } | null =
          null;
        for (const d of snap.docs) {
          const data = d.data() || {};
          const createdAtMs = toMs(data.createdAt);
          if (createdAtMs > 0 && (!newest || createdAtMs > newest.createdAtMs)) {
            newest = {
              id: d.id,
              createdAtMs,
              feedbackPushSentAt: data.feedbackPushSentAt,
            };
          }
        }
        setLatestBooking(newest);
      },
      () => undefined,
    );
    return unsub;
  }, [user?.uid]);

  // Trigger popup + one-time push notification strictly once per booking after delay
  useEffect(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (!user?.uid || !config?.enabled || !latestBooking) return;

    const storageKey = `rs_feedback_shown_${user.uid}_${latestBooking.id}`;
    try {
      if (window.localStorage.getItem(storageKey) === "1") return;
    } catch {
      /* ignore storage errors */
    }

    const now = Date.now();
    // Skip very old historical bookings so toggling ON never spams old orders
    if (now - latestBooking.createdAtMs > MAX_BOOKING_AGE_MS) return;

    const triggerAtMs = latestBooking.createdAtMs + config.delayMinutes * 60 * 1000;
    const waitMs = Math.max(0, triggerAtMs - now);

    const firePrompt = () => {
      try {
        if (window.localStorage.getItem(storageKey) === "1") return;
        window.localStorage.setItem(storageKey, "1");
      } catch {
        /* ignore */
      }

      setActiveFormUrl(config.formUrl || DEFAULT_FORM_URL);
      setOpen(true);

      // Ask backend to send push notification once per booking (idempotent server-side)
      if (!latestBooking.feedbackPushSentAt) {
        void user
          .getIdToken()
          .then((token) =>
            fetch("/api/bookings/feedback-notify", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ bookingId: latestBooking.id }),
            }),
          )
          .catch(() => undefined);
      }
    };

    if (waitMs === 0) {
      timerRef.current = window.setTimeout(firePrompt, 600);
    } else {
      timerRef.current = window.setTimeout(firePrompt, waitMs);
    }

    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [user, config, latestBooking]);

  if (!open) return null;

  const handleOpenForm = () => {
    setOpen(false);
    const url = activeFormUrl || DEFAULT_FORM_URL;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Please share your feedback"
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/50 p-4 animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-sm rounded-2xl border border-[#E2E8F0] bg-white p-6 text-center shadow-xl">
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close feedback popup"
          className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          <X className="size-4" />
        </button>

        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl border border-[#FED7AA] bg-[#FFF7ED] text-[#C86A37]">
          <MessageSquareHeart className="size-7" />
        </div>

        <h3 className="mt-4 text-lg font-extrabold text-[#0A0F1C]">
          Please share your feedback
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-[#64748B]">
          We hope your booking experience with Repair Series was smooth. Help us improve in 30
          seconds!
        </p>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={handleOpenForm}
            className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#C86A37] px-5 text-sm font-bold text-white transition-colors hover:bg-[#9A4206]"
          >
            Share Feedback
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="inline-flex h-10 w-full items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
          >
            Maybe Later
          </button>
        </div>
      </div>
    </div>
  );
}
