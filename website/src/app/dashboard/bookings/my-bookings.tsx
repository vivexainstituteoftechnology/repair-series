"use client";

import { collection, onSnapshot, query, where } from "firebase/firestore";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Check,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { RemoteImage as Image } from "@/components/remote-image";
import { useAuth } from "@/hooks/use-auth";
import { bookingDetailHref } from "@/lib/booking/routes";
import {
  getCustomerFourStepTimeline,
  getEffectiveBookingStatusColor,
  getEffectiveBookingStatusLabel,
  normalizeLifecycleStatus,
  normalizeStatus,
} from "@/lib/booking/status";
import type { BookingDoc } from "@/lib/booking/types";
import { getDb } from "@/lib/firebase/firestore";
import { canClaimRevisit } from "@/lib/booking/revisit";
import { SectionPromoBanner } from "@/components/home/promo-banner";
import { SkeletonBookingCard } from "@/components/ui/skeleton";

type BookingFilterKey =
  | "all"
  | "upcoming"
  | "assigned"
  | "in_progress"
  | "completed"
  | "cancelled";

const FILTER_PILLS: Array<{ key: BookingFilterKey; label: string }> = [
  { key: "all", label: "All" },
  { key: "upcoming", label: "Upcoming" },
  { key: "assigned", label: "Assigned" },
  { key: "in_progress", label: "In Progress" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

function getOrdinal(day: number): string {
  if (day > 3 && day < 21) return "th";
  switch (day % 10) {
    case 1:
      return "st";
    case 2:
      return "nd";
    case 3:
      return "rd";
    default:
      return "th";
  }
}

function toDateObj(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  if (typeof (raw as { toDate?: () => Date })?.toDate === "function") {
    const d = (raw as { toDate: () => Date }).toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (typeof raw === "number" || typeof raw === "string") {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Formats createdAt in IST as: "Booked at 11th Sep 2026, 09:07 pm"
 */
function formatBookedAtIST(raw: unknown): string {
  const date = toDateObj(raw);
  if (!date) return "Booked recently";
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).formatToParts(date);

    const dayStr = parts.find((p) => p.type === "day")?.value ?? "";
    const month = parts.find((p) => p.type === "month")?.value ?? "";
    const year = parts.find((p) => p.type === "year")?.value ?? "";
    const hour = parts.find((p) => p.type === "hour")?.value ?? "";
    const minute = parts.find((p) => p.type === "minute")?.value ?? "";
    const dayPeriod = (parts.find((p) => p.type === "dayPeriod")?.value ?? "").toLowerCase();
    const dayNum = Number(dayStr);

    if (!dayNum || !month || !year) return "Booked recently";
    return `Booked at ${dayNum}${getOrdinal(dayNum)} ${month} ${year}, ${hour}:${minute} ${dayPeriod}`;
  } catch {
    return "Booked recently";
  }
}

function matchesFilter(b: BookingDoc, key: BookingFilterKey): boolean {
  if (key === "all") return true;
  const st = normalizeStatus(b.status);
  const lc = normalizeLifecycleStatus(b);

  if (key === "cancelled") {
    return st === "cancelled" || st === "canceled" || lc === "CANCELLED";
  }
  if (key === "completed") {
    return (
      st === "completed" ||
      st === "visitonly" ||
      lc === "COMPLETED" ||
      lc === "VISIT_ONLY"
    );
  }
  if (key === "in_progress") {
    return (
      st === "inprogress" ||
      st === "started" ||
      st === "processing" ||
      st === "paused" ||
      lc === "JOB_STARTED" ||
      lc === "WORK_IN_PROGRESS" ||
      lc === "PAUSED"
    );
  }
  if (key === "assigned") {
    return (
      st === "assigned" ||
      st === "accepted" ||
      st === "partnerontheway" ||
      st === "onway" ||
      st === "arrived" ||
      st === "partnerarrived" ||
      lc === "PARTNER_ASSIGNED" ||
      lc === "PARTNER_ON_THE_WAY" ||
      lc === "PARTNER_ARRIVED" ||
      (Boolean(b.technicianId) && st !== "completed" && st !== "cancelled" && st !== "canceled")
    );
  }
  // upcoming
  return (
    (st === "new" || st === "pending" || st === "upcoming" || lc === "BOOKING_CREATED") &&
    !b.technicianId
  );
}

function getCancelledBadgeInfo(b: BookingDoc): {
  label: string;
  className: string;
} {
  const rec = b as unknown as Record<string, unknown>;
  const rStatus = String(rec.refundStatus || "").toUpperCase();
  if (rStatus === "PROCESSED") {
    return {
      label: "Cancelled · Refunded",
      className: "border-emerald-200 bg-emerald-50 text-emerald-700",
    };
  }
  if (rStatus === "PENDING" || rStatus === "PROCESSING") {
    return {
      label: "Cancelled · Refund Pending",
      className: "border-amber-200 bg-amber-50 text-amber-800",
    };
  }
  if (rStatus === "FAILED") {
    return {
      label: "Cancelled · Refund Initiating",
      className: "border-rose-200 bg-rose-50 text-rose-700",
    };
  }
  return {
    label: "Booking Cancelled",
    className: "border-red-100 bg-red-50 text-red-700",
  };
}

export function MyBookings() {
  const { user, loading: authLoading } = useAuth();
  const db = useMemo(() => getDb(), []);

  const [active, setActive] = useState<BookingFilterKey>("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [retryTick, setRetryTick] = useState(0);
  const [snapshotState, setSnapshotState] = useState<{
    uid: string;
    tick: number;
    rows: BookingDoc[];
    err: string | null;
  } | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim().toLowerCase());
    }, 300);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  useEffect(() => {
    if (authLoading || !db || !user) return;

    const q = query(collection(db, "bookings"), where("customerId", "==", user.uid));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows: BookingDoc[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Record<string, unknown>),
        }));
        rows.sort((a, b) => {
          const at = toDateObj(a.createdAt)?.getTime() ?? 0;
          const bt = toDateObj(b.createdAt)?.getTime() ?? 0;
          return bt - at;
        });
        setSnapshotState({ uid: user.uid, tick: retryTick, rows, err: null });
      },
      (e) => {
        setSnapshotState({ uid: user.uid, tick: retryTick, rows: [], err: e.message });
      },
    );

    return () => unsub();
  }, [authLoading, db, user, retryTick]);

  const currentSnap =
    user && snapshotState?.uid === user.uid && snapshotState.tick === retryTick
      ? snapshotState
      : null;

  const all = useMemo(() => currentSnap?.rows ?? [], [currentSnap]);
  const error =
    !authLoading && !db ? "Firebase is not configured." : currentSnap?.err ?? null;
  const loading = authLoading || (Boolean(db && user) && !currentSnap);

  const tabCounts = useMemo(() => {
    const map: Record<BookingFilterKey, number> = {
      all: all.length,
      upcoming: 0,
      assigned: 0,
      in_progress: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const b of all) {
      for (const pill of FILTER_PILLS) {
        if (pill.key !== "all" && matchesFilter(b, pill.key)) {
          map[pill.key] += 1;
        }
      }
    }
    return map;
  }, [all]);

  const filtered = useMemo(() => {
    return all.filter((b) => {
      if (!matchesFilter(b, active)) return false;
      if (!debouncedQuery) return true;
      const rec = b as unknown as Record<string, unknown>;
      const haystack = [
        b.serviceName,
        rec.serviceTitle,
        b.variationName,
        rec.variationTitle,
        b.bookingCode,
        b.id,
      ]
        .map((v) => String(v || "").toLowerCase())
        .join(" ");
      return haystack.includes(debouncedQuery);
    });
  }, [active, all, debouncedQuery]);

  return (
    <div className="pb-6">
      {/* Desktop-only heading (mobile uses the single top MobileAppHeader) */}
      <h1 className="mb-4 hidden text-2xl font-extrabold tracking-tight text-[#0a0f1c] md:block">
        My Bookings
      </h1>

      {/* Prominent 300ms debounced Search Bar */}
      <div className="relative mb-3.5">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4.5 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search your bookings"
          aria-label="Search your bookings"
          className="h-11 w-full rounded-lg border border-[#E2E8F0] bg-white pl-10 pr-10 text-sm font-medium text-[#0A0F1C] outline-none transition-colors placeholder:text-[#94A3B8] focus:border-[#C86A37] focus:ring-2 focus:ring-[#C86A37]/15"
        />
        {searchInput ? (
          <button
            type="button"
            onClick={() => setSearchInput("")}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </div>

      {/* Filter Pills */}
      <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
        {FILTER_PILLS.map((t) => {
          const count = tabCounts[t.key] ?? 0;
          const isActive = active === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActive(t.key)}
              className={[
                "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-all active:scale-95 sm:px-4",
                isActive
                  ? "border-[#C86A37] bg-[#C86A37] text-white shadow-xs"
                  : "border-slate-200 bg-white text-slate-700 hover:border-[#C86A37]/40 hover:bg-[#FFF7ED]",
              ].join(" ")}
            >
              <span>{t.label}</span>
              {count > 0 ? (
                <span
                  className={[
                    "rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none",
                    isActive
                      ? "bg-white/25 text-white"
                      : "bg-slate-100 text-slate-600",
                  ].join(" ")}
                >
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="-mx-4 my-2.5 md:mx-0">
        <SectionPromoBanner section="bookings" />
      </div>

      {error ? (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50/70 p-6 text-center">
          <div className="text-sm font-bold text-rose-900">Couldn&apos;t load bookings</div>
          <div className="mt-1 text-xs text-rose-700">{error}</div>
          <button
            type="button"
            onClick={() => setRetryTick((t) => t + 1)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white transition active:scale-95 hover:bg-slate-800"
          >
            <RefreshCw className="size-3.5" />
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="mt-4 grid gap-3.5 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <SkeletonBookingCard key={idx} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xs">
          <div className="text-base font-bold text-[#0a0f1c]">
            {debouncedQuery ? "No matching bookings" : "No bookings in this section"}
          </div>
          <div className="mt-1.5 text-sm text-[#64748b]">
            {debouncedQuery
              ? "Try a different service name, variation, or booking ID."
              : "Explore doorstep services and book a verified partner in minutes."}
          </div>
          {debouncedQuery ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setSearchInput("")}
              className="mt-4 rounded-full"
            >
              Clear search
            </Button>
          ) : (
            <Link href="/services" className="mt-4 inline-block">
              <Button variant="outline" size="lg" className="rounded-full">
                Browse services
              </Button>
            </Link>
          )}
        </div>
      ) : (
        <div className="mt-4 grid gap-3.5 md:grid-cols-2">
          {filtered.map((b) => {
            const rec = b as unknown as Record<string, unknown>;
            const thumb = String(
              rec.variationImage ||
                rec.variationImageUrl ||
                rec.serviceImage ||
                rec.serviceImageUrl ||
                rec.image ||
                "",
            ).trim();
            const serviceTitle = String(b.serviceName || rec.serviceTitle || "Service").trim();
            const variationTitle = String(
              b.variationName || rec.variationTitle || "",
            ).trim();
            const displayTitle = variationTitle
              ? `${serviceTitle} — ${variationTitle}`
              : serviceTitle;
            const bookedAtLabel = formatBookedAtIST(b.createdAt);
            const timeline = getCustomerFourStepTimeline(b);
            const cancelBadge = timeline.cancelled ? getCancelledBadgeInfo(b) : null;

            return (
              <Link
                key={b.id}
                href={bookingDetailHref(b.id)}
                className="group block rounded-xl border border-[#E2E8F0] bg-white p-3.5 transition-colors active:scale-[0.99] hover:border-[#C86A37]/50 sm:p-4"
              >
                {/* Top Row: 2-column thumbnail + title/bookedAt */}
                <div className="flex items-start gap-3">
                  <div className="relative aspect-square w-18 shrink-0 overflow-hidden rounded-xl border border-slate-100 bg-slate-50 sm:w-20">
                    {thumb ? (
                      <Image
                        src={thumb}
                        alt={displayTitle}
                        fill
                        loading="lazy"
                        sizes="80px"
                        className="object-cover"
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center text-[#C86A37]">
                        <Sparkles className="size-6" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="line-clamp-2 text-sm font-extrabold leading-snug text-[#0a0f1c] sm:text-[15px]">
                        {displayTitle}
                      </h2>
                      <span
                        className={[
                          "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap",
                          getEffectiveBookingStatusColor(b),
                        ].join(" ")}
                      >
                        {getEffectiveBookingStatusLabel(b)}
                      </span>
                    </div>

                    <p className="mt-1.5 text-xs font-medium text-[#64748b]">
                      {bookedAtLabel}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] font-semibold text-slate-400">
                      {b.bookingCode ?? `#${b.id.slice(-8).toUpperCase()}`}
                    </p>
                    {(() => {
                      const rec = b as Record<string, unknown>;
                      const lc = String(rec.lifecycleStatus || "").toUpperCase();
                      const st = String(rec.status || "").toLowerCase();
                      const isDoneOrStarted =
                        Boolean(rec.jobStartedAt) ||
                        ["JOB_STARTED", "WORK_IN_PROGRESS", "COMPLETED", "VISIT_ONLY", "CANCELLED"].includes(lc) ||
                        ["inprogress", "completed", "cancelled", "visit only"].includes(st);
                      const hasOtp =
                        !isDoneOrStarted &&
                        (rec.otpActive === true ||
                          Boolean(rec.otpHash) ||
                          String(rec.otp ?? rec.startOtp ?? "").replace(/\D/g, "").length === 4);
                      if (!hasOtp) return null;
                      return (
                        <span className="mt-1.5 inline-flex items-center rounded-full border border-[#F1DFD2] bg-[#FFF8F3] px-2.5 py-0.5 text-[10px] font-bold text-[#C86A37]">
                          Start OTP Ready · Tap to view
                        </span>
                      );
                    })()}
                  </div>
                </div>

                {/* Bottom Section: Compact 4-step Booking Status Timeline */}
                <div className="mt-3 border-t border-slate-100 pt-3">
                  {timeline.cancelled && cancelBadge ? (
                    <div
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${cancelBadge.className}`}
                    >
                      <XCircle className="size-3.5" />
                      <span>{cancelBadge.label}</span>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-1">
                      {timeline.steps.map((step, idx) => (
                        <div key={step.label} className="flex flex-1 items-center last:flex-none">
                          <div className="flex flex-col items-center gap-1 min-w-[46px]">
                            <span
                              className={[
                                "flex size-5 items-center justify-center rounded-full text-[10px] font-bold transition-colors",
                                step.done
                                  ? "bg-[#C86A37] text-white"
                                  : "border border-slate-200 bg-slate-50 text-slate-300",
                                step.active && !step.done
                                  ? "ring-2 ring-[#C86A37]/25 border-[#C86A37]"
                                  : "",
                                step.active && step.done
                                  ? "ring-2 ring-[#C86A37]/25"
                                  : "",
                              ].join(" ")}
                            >
                              {step.done ? <Check className="size-3 stroke-[3]" /> : idx + 1}
                            </span>
                            <span
                              className={[
                                "text-[10px] font-semibold leading-none whitespace-nowrap",
                                step.done ? "text-[#0a0f1c]" : "text-slate-400",
                              ].join(" ")}
                            >
                              {step.label}
                            </span>
                          </div>
                          {idx < timeline.steps.length - 1 ? (
                            <div
                              className={[
                                "mx-0.5 mb-3.5 h-0.5 flex-1 rounded-full",
                                timeline.steps[idx + 1]?.done
                                  ? "bg-[#C86A37]"
                                  : "bg-slate-200",
                              ].join(" ")}
                            />
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {canClaimRevisit(rec) ? (
                  <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-3 py-1.5 text-xs font-bold text-green-700">
                    Free revisit available — tap to claim
                  </div>
                ) : null}

                {normalizeStatus(b.status) === "completed" ? (
                  b.customerRating != null ? (
                    <div className="mt-2.5 flex items-center justify-between rounded-xl border border-[#C86A37]/20 bg-[#FFF7ED]/70 px-3 py-1.5 text-xs text-[#0a0f1c]">
                      <span className="flex items-center gap-1 font-semibold text-[#C86A37]">
                        <Star className="size-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                        Rated {b.customerRating}/5
                      </span>
                      <span className="text-[11px] font-medium text-[#64748b]">
                        Edit Review &rarr;
                      </span>
                    </div>
                  ) : (
                    <div className="mt-2.5 flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
                      <span className="flex items-center gap-1">
                        <Star className="size-3.5 fill-amber-500 text-amber-500" />
                        Rate your experience
                      </span>
                      <span className="text-[11px] font-bold text-[#C86A37]">
                        Write Review &rarr;
                      </span>
                    </div>
                  )
                ) : null}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
