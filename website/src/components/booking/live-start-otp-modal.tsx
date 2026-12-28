"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { Check, Copy, KeyRound, ShieldCheck, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useRegisterOverlay } from "@/lib/navigation/overlay-stack";
import { getDb } from "@/lib/firebase/firestore";
import { bookingDetailHref } from "@/lib/booking/routes";
import { normalizeStatus } from "@/lib/booking/status";

type ActiveOtpBooking = {
  id: string;
  bookingCode: string;
  otp: string;
  otpKey: string;
  serviceName: string;
  partnerName: string;
  minsLeft: number;
};

const DISMISSED_KEY = "rs_dismissed_start_otps_v1";

function toMs(val: unknown): number | null {
  if (!val) return null;
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof (val as { toDate?: () => Date })?.toDate === "function") {
    return (val as { toDate: () => Date }).toDate().getTime();
  }
  if (typeof val === "string") {
    const t = Date.parse(val);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

function loadDismissed(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function saveDismissed(set: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(Array.from(set).slice(-30)));
  } catch {
    /* ignore quota */
  }
}

/**
 * Global live Start-Job OTP modal mounted once in AppProviders.
 * Pops up immediately above all screens/headers/docks (z-[9999] portal)
 * whenever the assigned partner sends a 4-digit start OTP, and auto-closes
 * once the booking transitions to JOB_STARTED / InProgress / Completed / Cancelled.
 */
export function LiveStartOtpModal() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const db = useMemo(() => getDb(), []);
  const [activeOtp, setActiveOtp] = useState<ActiveOtpBooking | null>(null);
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(() => loadDismissed());
  const [copied, setCopied] = useState(false);
  const [privateOtpTarget, setPrivateOtpTarget] = useState<{
    id: string;
    bookingCode: string;
    serviceName: string;
    partnerName: string;
    expiresAtMs: number | null;
    generatedAtMs: number | null;
  } | null>(null);

  const handleDismiss = useCallback(() => {
    if (!activeOtp) return;
    setDismissedKeys((prev) => {
      const next = new Set(prev);
      next.add(activeOtp.otpKey);
      saveDismissed(next);
      return next;
    });
    setActiveOtp(null);
  }, [activeOtp]);

  useRegisterOverlay(Boolean(activeOtp), handleDismiss);

  useEffect(() => {
    if (authLoading || !db || !user) return;

    const q = query(collection(db, "bookings"), where("customerId", "==", user.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const now = Date.now();
        let candidate: ActiveOtpBooking | null = null;

        for (const docSnap of snap.docs) {
          const b = (docSnap.data() || {}) as Record<string, unknown>;
          const status = normalizeStatus(b.status);
          const lifecycle = String(b.lifecycleStatus || "").toUpperCase();

          // Ignore started, completed, visit-only, or cancelled jobs
          if (
            b.jobStartedAt ||
            lifecycle === "JOB_STARTED" ||
            lifecycle === "WORK_IN_PROGRESS" ||
            lifecycle === "COMPLETED" ||
            lifecycle === "VISIT_ONLY" ||
            lifecycle === "CANCELLED" ||
            status === "InProgress" ||
            status === "Completed" ||
            status === "Cancelled"
          ) {
            continue;
          }

          const otpRaw = String(b.otp ?? b.startOtp ?? "").replace(/\D/g, "");
          const expiresAtMs = toMs(b.otpExpiresAt);
          const generatedAtMs = toMs(b.otpGeneratedAt ?? b.otpSentAt);

          if (expiresAtMs && expiresAtMs <= now) continue;
          if (!expiresAtMs && generatedAtMs && now - generatedAtMs > 15 * 60_000) continue;

          if (otpRaw.length === 4) {
            const otpKey = `${docSnap.id}:${otpRaw}:${generatedAtMs ?? expiresAtMs ?? "active"}`;
            if (dismissedKeys.has(otpKey)) continue;

            const effectiveExpiresAtMs = expiresAtMs ?? (generatedAtMs ? generatedAtMs + 15 * 60_000 : null);
            candidate = {
              id: docSnap.id,
              bookingCode: String(b.bookingCode || docSnap.id.slice(-8).toUpperCase()),
              otp: otpRaw,
              otpKey,
              serviceName: String(b.serviceName || b.serviceTitle || "Your Service"),
              partnerName: String(b.technicianName || b.partnerName || "Service Partner"),
              minsLeft: effectiveExpiresAtMs
                ? Math.max(1, Math.ceil((effectiveExpiresAtMs - now) / 60_000))
                : 15,
            };
            break;
          }

          // New hashed OTP model: plaintext OTP lives strictly in customer-only private/startOtp
          if (b.otpActive === true || Boolean(b.otpHash)) {
            setPrivateOtpTarget({
              id: docSnap.id,
              bookingCode: String(b.bookingCode || docSnap.id.slice(-8).toUpperCase()),
              serviceName: String(b.serviceName || b.serviceTitle || "Your Service"),
              partnerName: String(b.technicianName || b.partnerName || "Service Partner"),
              expiresAtMs,
              generatedAtMs,
            });
            setActiveOtp(null);
            return;
          }
        }

        setPrivateOtpTarget(null);
        setActiveOtp(candidate);
      },
      () => {},
    );

    return () => unsub();
  }, [authLoading, db, user, dismissedKeys]);

  // Listen to customer-only private start OTP doc when booking has otpActive/otpHash
  useEffect(() => {
    if (authLoading || !db || !user || !privateOtpTarget) return;
    const unsub = onSnapshot(
      doc(db, "bookings", privateOtpTarget.id, "private", "startOtp"),
      (snap) => {
        if (!snap.exists()) {
          setActiveOtp(null);
          return;
        }
        const now = Date.now();
        const data = (snap.data() || {}) as Record<string, unknown>;
        const otpRaw = String(data.otp ?? "").replace(/\D/g, "");
        if (otpRaw.length !== 4) {
          setActiveOtp(null);
          return;
        }
        const expiresAtMs = toMs(data.otpExpiresAt) ?? privateOtpTarget.expiresAtMs;
        const generatedAtMs = toMs(data.otpGeneratedAt) ?? privateOtpTarget.generatedAtMs;
        if (expiresAtMs && expiresAtMs <= now) {
          setActiveOtp(null);
          return;
        }
        const otpKey = `${privateOtpTarget.id}:${otpRaw}:${generatedAtMs ?? expiresAtMs ?? "active"}`;
        if (dismissedKeys.has(otpKey)) {
          setActiveOtp(null);
          return;
        }
        const effectiveExpiresAtMs = expiresAtMs ?? (generatedAtMs ? generatedAtMs + 15 * 60_000 : null);
        setActiveOtp({
          id: privateOtpTarget.id,
          bookingCode: privateOtpTarget.bookingCode,
          otp: otpRaw,
          otpKey,
          serviceName: privateOtpTarget.serviceName,
          partnerName: privateOtpTarget.partnerName,
          minsLeft: effectiveExpiresAtMs
            ? Math.max(1, Math.ceil((effectiveExpiresAtMs - now) / 60_000))
            : 15,
        });
      },
      () => {},
    );
    return () => unsub();
  }, [authLoading, db, user, privateOtpTarget, dismissedKeys]);

  // Lock scroll when popup is visible
  useEffect(() => {
    if (!activeOtp || typeof document === "undefined") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [activeOtp]);

  const handleCopy = async () => {
    if (!activeOtp) return;
    try {
      await navigator.clipboard.writeText(activeOtp.otp);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore clipboard denial */
    }
  };

  if (!user || !activeOtp || typeof document === "undefined") return null;

  const minsLeft = activeOtp.minsLeft;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="live-otp-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
        onClick={handleDismiss}
      />
      <div className="relative z-[10000] w-full max-w-sm overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-xl">
        <div className="bg-[#C86A37] px-5 py-4 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-xl bg-white/20">
                <KeyRound className="size-5 text-white" />
              </span>
              <div>
                <h2 id="live-otp-title" className="text-base font-extrabold leading-tight">
                  Start-Job OTP Ready
                </h2>
                <p className="text-[11px] font-medium text-white/90">
                  Share this code with your partner to start work
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss OTP popup"
              className="rounded-full p-1 text-white/80 hover:bg-white/15 hover:text-white transition"
            >
              <X className="size-4.5" />
            </button>
          </div>
        </div>

        <div className="p-5 text-center">
          <div className="mx-auto inline-flex items-center gap-3 rounded-2xl border-2 border-dashed border-[#C86A37]/40 bg-[#FFF7ED] px-5 py-3">
            <span className="font-mono text-4xl font-black tracking-[0.28em] text-[#9A4206]">
              {activeOtp.otp}
            </span>
            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label="Copy OTP"
              className="flex size-9 items-center justify-center rounded-xl bg-white text-[#C86A37] border border-orange-200 shadow-2xs transition active:scale-95 hover:bg-orange-50"
            >
              {copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
            </button>
          </div>

          <p className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
            <ShieldCheck className="size-3.5" />
            Valid for ~{minsLeft} min{minsLeft === 1 ? "" : "s"}
          </p>

          <div className="mt-4 rounded-2xl bg-slate-50 p-3 text-left text-xs space-y-1 border border-slate-100">
            <div className="flex justify-between gap-2">
              <span className="font-medium text-slate-500">Service</span>
              <span className="font-bold text-slate-900 truncate max-w-[65%]">
                {activeOtp.serviceName}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="font-medium text-slate-500">Partner</span>
              <span className="font-bold text-slate-900 truncate">{activeOtp.partnerName}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="font-medium text-slate-500">Booking ID</span>
              <span className="font-mono font-bold text-slate-700">{activeOtp.bookingCode}</span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDismiss}
              className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2.5 text-xs font-semibold text-[#1E293B] transition-colors active:scale-[0.98] hover:bg-slate-50"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={() => {
                const target = bookingDetailHref(activeOtp.id);
                handleDismiss();
                router.push(target);
              }}
              className="rounded-lg bg-[#C86A37] px-3 py-2.5 text-xs font-semibold text-white transition-colors active:scale-[0.98] hover:bg-[#9A4206]"
            >
              View Booking
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
