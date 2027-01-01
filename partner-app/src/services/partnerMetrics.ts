import { BookingDoc } from "../types/booking";
import { PartnerDoc } from "../types/partner";
import {
  BusySlotRecord,
  PARTNER_DAY_SLOTS,
  formatDateKey,
  hasCustomerBookingInSlot,
  parseDateKey,
} from "./calendarService";

export type PartnerRankTier = "Gold" | "Silver" | "Bronze" | "Starter";

export type TargetMetricId =
  | "rating"
  | "cancellations"
  | "peak_unavailable"
  | "weekend_unavailable"
  | "revisit_error";

/** Annual rank-protected break quota per calendar year (Jan 1 - Dec 31). */
export const ANNUAL_BREAK_DAYS_QUOTA = 75;

/**
 * Single source of truth for Partner Rank Thresholds across TargetScreen,
 * CancellationsDetail, RatingDetail, Availability checks, and PastRanks.
 */
export const RANK_THRESHOLDS = {
  gold: {
    ratingMin: 4.8,
    cancellationsMax: 2,
    peakUnavailableMax: 24,
    weekendUnavailableMax: 16,
    revisitErrorMax: 4,
  },
  silver: {
    ratingMin: 4.7,
    cancellationsMax: 3,
    peakUnavailableMax: 30,
    weekendUnavailableMax: 21,
    revisitErrorMax: 6,
  },
  bronze: {
    ratingMin: 4.6,
    cancellationsMax: 5,
    peakUnavailableMax: 36,
    weekendUnavailableMax: 31,
    revisitErrorMax: 9,
  },
} as const;

export const RANK_LIMITS = {
  weekdayPeak: {
    gold: RANK_THRESHOLDS.gold.peakUnavailableMax,
    silver: RANK_THRESHOLDS.silver.peakUnavailableMax,
    bronze: RANK_THRESHOLDS.bronze.peakUnavailableMax,
  },
  weekend: {
    gold: RANK_THRESHOLDS.gold.weekendUnavailableMax,
    silver: RANK_THRESHOLDS.silver.weekendUnavailableMax,
    bronze: RANK_THRESHOLDS.bronze.weekendUnavailableMax,
  },
} as const;

export interface PartnerReviewItem {
  id: string;
  rating: number;
  comment: string;
  dateLabel: string;
  bookingId: string;
}

export interface PastRankCycleItem {
  id: string;
  rank: PartnerRankTier;
  periodLabel: string;
  isCurrent?: boolean;
  rating?: number | null;
  cancellations?: number | null;
  peakUnavailableHours?: number | null;
  weekendUnavailableHours?: number | null;
  revisitErrorPct?: number | null;
}

export interface TargetMetricSummary {
  id: TargetMetricId;
  title: string;
  targetHint: string;
  displayValue: string;
  numericValue: number;
  unitLabel: string;
  meetsBronze: boolean;
  meetsActiveRank: boolean;
  achievedTier: PartnerRankTier;
  goldLimitLabel: string;
  silverLimitLabel: string;
  bronzeLimitLabel: string;
  statusBanner: string;
  items: Array<{ id: string; title: string; subtitle: string; value?: string; bookingId?: string }>;
  faqs: Array<{ question: string; answer: string }>;
}

export interface PartnerTargetReport {
  cycleLabel: string;
  nextReviewLabel: string;
  currentRank: PartnerRankTier;
  activeThresholdTier: "gold" | "silver" | "bronze";
  availabilityRank: PartnerRankTier;
  peakTier: PartnerRankTier;
  weekendTier: PartnerRankTier;
  peakUnavailableHours: number;
  weekendUnavailableHours: number;
  nextRank: PartnerRankTier | null;
  motivationText: string;
  metrics: TargetMetricSummary[];
  recentRatings: number[];
  ratedReviews: PartnerReviewItem[];
  pendingRatingsCount: number;
  completedInCycle: number;
  revisitCount: number;
  pastRanks: PastRankCycleItem[];
  lifetimeRankCounts: {
    bronze: number;
    silver: number;
    gold: number;
  };
}

const PEAK_SLOT_SET = new Set(PARTNER_DAY_SLOTS.filter((s) => s.isPeak).map((s) => s.slotIndex));

function toDateMs(raw: any): number {
  if (!raw) return 0;
  if (typeof raw === "object" && typeof raw.seconds === "number") return raw.seconds * 1000;
  if (typeof raw === "object" && typeof raw.toMillis === "function") {
    try {
      return raw.toMillis();
    } catch {
      return 0;
    }
  }
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatHourNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return String(Number(rounded.toFixed(2)));
}

export function getCycleWindow(now = new Date()): {
  start: Date;
  end: Date;
  startKey: string;
  endKey: string;
  cycleLabel: string;
  nextReviewLabel: string;
} {
  // 28th to 27th rolling monthly tier evaluation cycle
  const day = now.getDate();
  const start =
    day >= 28
      ? new Date(now.getFullYear(), now.getMonth(), 28, 0, 0, 0)
      : new Date(now.getFullYear(), now.getMonth() - 1, 28, 0, 0, 0);
  const end =
    day >= 28
      ? new Date(now.getFullYear(), now.getMonth() + 1, 27, 23, 59, 59)
      : new Date(now.getFullYear(), now.getMonth() - 0, 27, 23, 59, 59);

  const fmtLong = (d: Date) =>
    d.toLocaleDateString("en-IN", { day: "numeric", month: "long" });
  return {
    start,
    end,
    startKey: formatDateKey(start),
    endKey: formatDateKey(end),
    cycleLabel: `${fmtLong(start)} - ${fmtLong(end)}`,
    nextReviewLabel: dFormatShort(end),
  };
}

function dFormatShort(d: Date): string {
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function formatCancelledDateTime(b: BookingDoc): string {
  const rawDate = String(b.scheduledDate || "").trim();
  const rawTime = String(b.scheduledTime || "").trim();
  const parsed = rawDate ? parseDateKey(rawDate) : null;
  const datePart =
    parsed && !Number.isNaN(parsed.getTime())
      ? parsed.toLocaleDateString("en-IN", { day: "numeric", month: "short" })
      : rawDate || "Recent";
  const timePart = rawTime ? rawTime.split("-")[0].trim().toLowerCase() : "";
  return timePart ? `${datePart}, ${timePart}` : datePart;
}

export function tierRankOrder(t: PartnerRankTier): number {
  if (t === "Gold") return 3;
  if (t === "Silver") return 2;
  if (t === "Bronze") return 1;
  return 0;
}

function normalizeRankTier(raw: unknown): PartnerRankTier {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "gold") return "Gold";
  if (s === "silver") return "Silver";
  if (s === "bronze") return "Bronze";
  return "Starter";
}

export function weakerRankTier(tiers: PartnerRankTier[]): PartnerRankTier {
  const min = Math.min(...tiers.map(tierRankOrder));
  if (min >= 3) return "Gold";
  if (min === 2) return "Silver";
  if (min === 1) return "Bronze";
  return "Starter";
}

export function rankForWeekdayPeakHours(hours: number): PartnerRankTier {
  if (hours <= RANK_THRESHOLDS.gold.peakUnavailableMax) return "Gold";
  if (hours <= RANK_THRESHOLDS.silver.peakUnavailableMax) return "Silver";
  if (hours <= RANK_THRESHOLDS.bronze.peakUnavailableMax) return "Bronze";
  return "Starter";
}

export function rankForWeekendHours(hours: number): PartnerRankTier {
  if (hours <= RANK_THRESHOLDS.gold.weekendUnavailableMax) return "Gold";
  if (hours <= RANK_THRESHOLDS.silver.weekendUnavailableMax) return "Silver";
  if (hours <= RANK_THRESHOLDS.bronze.weekendUnavailableMax) return "Bronze";
  return "Starter";
}

export function getAnnualBreakSummary(
  busySlotsByDate: Record<string, Record<number, BusySlotRecord>>,
  partnerDoc?: PartnerDoc | null,
  year = String(new Date().getFullYear()),
): {
  year: string;
  quota: number;
  used: number;
  remaining: number;
  exemptDateSet: Set<string>;
} {
  const byYear = new Map<string, Set<string>>();
  const addDate = (dk: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dk)) return;
    const yr = dk.slice(0, 4);
    if (!byYear.has(yr)) byYear.set(yr, new Set<string>());
    byYear.get(yr)!.add(dk);
  };

  // Source 1: server-persisted breakDatesByYear on partnerDoc
  const rawByYear = (partnerDoc as any)?.breakDatesByYear;
  if (rawByYear && typeof rawByYear === "object") {
    for (const [yr, list] of Object.entries(rawByYear)) {
      if (Array.isArray(list)) {
        for (const dk of list) addDate(String(dk || "").trim());
      } else if (yr && typeof list === "string") {
        addDate(list.trim());
      }
    }
  }

  // Source 2: legacy busySlots marked with source === "partner_break" (or full-day >= 8 self-blocked slots)
  for (const [dk, slotMap] of Object.entries(busySlotsByDate)) {
    const selfBlocked = Object.values(slotMap).filter((r) => !hasCustomerBookingInSlot(r));
    if (selfBlocked.length === 0) continue;
    const isBreak =
      selfBlocked.some((r) => r.source === "partner_break") || selfBlocked.length >= 8;
    if (isBreak) addDate(dk);
  }

  const exemptDateSet = new Set<string>();
  for (const dateSet of byYear.values()) {
    const sorted = Array.from(dateSet).sort();
    sorted.slice(0, ANNUAL_BREAK_DAYS_QUOTA).forEach((dk) => exemptDateSet.add(dk));
  }

  const used = byYear.get(year)?.size || 0;
  return {
    year,
    quota: ANNUAL_BREAK_DAYS_QUOTA,
    used,
    remaining: Math.max(0, ANNUAL_BREAK_DAYS_QUOTA - used),
    exemptDateSet,
  };
}

export function calculateAvailabilityBreakdown(
  busySlotsByDate: Record<string, Record<number, BusySlotRecord>>,
  startKey?: string,
  endKey?: string,
  partnerDoc?: PartnerDoc | null,
) {
  const window = getCycleWindow();
  const sKey = startKey || window.startKey;
  const eKey = endKey || window.endKey;
  const { exemptDateSet } = getAnnualBreakSummary(busySlotsByDate, partnerDoc);

  const peakDayHours: Record<string, number> = {};
  const weekendDayHours: Record<string, number> = {};
  let peakUnavailableHours = 0;
  let weekendUnavailableHours = 0;

  for (const [dateKey, slotMap] of Object.entries(busySlotsByDate)) {
    if (dateKey < sKey || dateKey > eKey) continue;
    // Rank-protected break days (up to 75/year) never penalize peak/weekend unavailable hours
    if (exemptDateSet.has(dateKey)) continue;
    const dateObj = parseDateKey(dateKey);
    const dayOfWeek = dateObj.getDay(); // 0=Sun, 6=Sat
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

    for (const rec of Object.values(slotMap)) {
      if (hasCustomerBookingInSlot(rec)) continue; // Customer bookings do not penalize availability rank
      if (rec.source === "partner_break" && rec.exemptFromRank === true) continue;
      const hrs = rec.durationHours != null && rec.durationHours > 0 ? rec.durationHours : 1;
      if (!isWeekend && PEAK_SLOT_SET.has(rec.slotIndex)) {
        peakUnavailableHours = Math.round((peakUnavailableHours + hrs) * 100) / 100;
        peakDayHours[dateKey] = Math.round(((peakDayHours[dateKey] || 0) + hrs) * 100) / 100;
      }
      if (isWeekend) {
        weekendUnavailableHours = Math.round((weekendUnavailableHours + hrs) * 100) / 100;
        weekendDayHours[dateKey] =
          Math.round(((weekendDayHours[dateKey] || 0) + hrs) * 100) / 100;
      }
    }
  }

  const peakTier = rankForWeekdayPeakHours(peakUnavailableHours);
  const weekendTier = rankForWeekendHours(weekendUnavailableHours);
  // Weakest-of-both governs overall availability rank
  const availabilityRank = weakerRankTier([peakTier, weekendTier]);

  return {
    peakDayHours,
    weekendDayHours,
    peakUnavailableHours,
    weekendUnavailableHours,
    peakTier,
    weekendTier,
    availabilityRank,
  };
}

export function simulateSlotAdjustmentRankImpact(params: {
  partnerDoc: PartnerDoc | null;
  bookings: BookingDoc[];
  busySlotsByDate: Record<string, Record<number, BusySlotRecord>>;
  proposedChanges: Array<{ dateKey: string; slotIndex: number; makeUnavailable: boolean }>;
}) {
  const { partnerDoc, bookings, busySlotsByDate, proposedChanges } = params;
  const beforeReport = computePartnerTargetReport({
    partnerDoc,
    bookings,
    busySlotsByDate,
  });

  const cloned: Record<string, Record<number, BusySlotRecord>> = {};
  for (const [dk, map] of Object.entries(busySlotsByDate)) {
    cloned[dk] = { ...map };
  }

  for (const ch of proposedChanges) {
    if (!cloned[ch.dateKey]) cloned[ch.dateKey] = {};
    const existing = cloned[ch.dateKey][ch.slotIndex];
    if (hasCustomerBookingInSlot(existing)) continue;
    if (ch.makeUnavailable) {
      cloned[ch.dateKey][ch.slotIndex] = {
        id: `${ch.dateKey}_${ch.slotIndex}`,
        date: ch.dateKey,
        slotIndex: ch.slotIndex,
        status: "busy",
        source: "partner_calendar",
      };
    } else {
      delete cloned[ch.dateKey][ch.slotIndex];
    }
  }

  const afterReport = computePartnerTargetReport({
    partnerDoc,
    bookings,
    busySlotsByDate: cloned,
  });

  const addedPeakHours = Math.max(
    0,
    Math.round((afterReport.peakUnavailableHours - beforeReport.peakUnavailableHours) * 100) / 100,
  );
  const addedWeekendHours = Math.max(
    0,
    Math.round((afterReport.weekendUnavailableHours - beforeReport.weekendUnavailableHours) * 100) /
      100,
  );
  const dropsOverallRank =
    tierRankOrder(afterReport.currentRank) < tierRankOrder(beforeReport.currentRank);
  const dropsAvailabilityRank =
    tierRankOrder(afterReport.availabilityRank) < tierRankOrder(beforeReport.availabilityRank);

  return {
    addedPeakHours,
    addedWeekendHours,
    peakHoursBefore: beforeReport.peakUnavailableHours,
    peakHoursAfter: afterReport.peakUnavailableHours,
    weekendHoursBefore: beforeReport.weekendUnavailableHours,
    weekendHoursAfter: afterReport.weekendUnavailableHours,
    rankBefore: beforeReport.currentRank,
    rankAfter: afterReport.currentRank,
    availabilityRankBefore: beforeReport.availabilityRank,
    availabilityRankAfter: afterReport.availabilityRank,
    dropsRank: dropsOverallRank || dropsAvailabilityRank,
  };
}

export function computePartnerTargetReport(params: {
  partnerDoc: PartnerDoc | null;
  bookings: BookingDoc[];
  busySlotsByDate: Record<string, Record<number, BusySlotRecord>>;
}): PartnerTargetReport {
  const { partnerDoc, bookings, busySlotsByDate } = params;
  const { start, end, startKey, endKey, cycleLabel, nextReviewLabel } = getCycleWindow();
  const startMs = start.getTime();
  const endMs = end.getTime();

  // 1. Rating (last 50 rated jobs; new partners with 0 ratings default to Gold tier eligibility)
  const ratedBookings = bookings
    .filter((b) => Number(b.customerRating ?? b.rating ?? 0) > 0)
    .sort(
      (a, b) =>
        toDateMs(b.completedAt || b.updatedAt || b.createdAt) -
        toDateMs(a.completedAt || a.updatedAt || a.createdAt),
    )
    .slice(0, 50);

  const hasDocRating = Number(partnerDoc?.ratingCount || 0) > 0 && Number(partnerDoc?.rating || 0) > 0;
  const avgFromBookings =
    ratedBookings.length > 0
      ? ratedBookings.reduce((sum, b) => sum + Number(b.customerRating ?? b.rating ?? 0), 0) /
        ratedBookings.length
      : 0;
  const ratingVal = hasDocRating
    ? Number(partnerDoc?.rating || 0)
    : avgFromBookings > 0
      ? Math.round(avgFromBookings * 100) / 100
      : 0;
  const ratingCount = Math.max(Number(partnerDoc?.ratingCount || 0), ratedBookings.length);
  const recentRatings = ratedBookings
    .slice(0, 8)
    .map((b) => Math.round(Number(b.customerRating ?? b.rating ?? 5) * 10) / 10);

  const ratedReviews: PartnerReviewItem[] = ratedBookings.map((b) => {
    const score = Math.round(Number(b.customerRating ?? b.rating ?? 5) * 10) / 10;
    const rawComment = String(
      (b as any).customerReview || (b as any).reviewComment || (b as any).ratingComment || (b as any).feedback || "",
    ).trim();
    const dateMs = toDateMs(b.completedAt || b.updatedAt || b.createdAt);
    const dateLabel = dateMs
      ? new Date(dateMs).toLocaleDateString("en-IN", { day: "numeric", month: "short" })
      : String(b.scheduledDate || "");
    return {
      id: b.id,
      rating: score,
      comment: rawComment,
      dateLabel,
      bookingId: b.id,
    };
  });

  // Recently completed jobs within the 96-hour reflection window still awaiting rating display
  const ninetySixHoursAgo = Date.now() - 96 * 60 * 60 * 1000;
  const pendingRatingsCount = bookings.filter((b) => {
    const st = String(b.status || "").toLowerCase();
    if (st !== "completed") return false;
    if (Number(b.customerRating ?? b.rating ?? 0) > 0) return false;
    const ms = toDateMs(b.completedAt || b.updatedAt || b.createdAt);
    return ms >= ninetySixHoursAgo;
  }).length;

  const ratingTier: PartnerRankTier =
    ratingCount === 0
      ? "Gold"
      : ratingVal >= RANK_THRESHOLDS.gold.ratingMin
        ? "Gold"
        : ratingVal >= RANK_THRESHOLDS.silver.ratingMin
          ? "Silver"
          : ratingVal >= RANK_THRESHOLDS.bronze.ratingMin
            ? "Bronze"
            : "Starter";

  // 2. Cancellations in cycle (partner-initiated only)
  const cancelledInCycle = bookings
    .filter((b) => {
      const st = String(b.status || "").toLowerCase();
      if (st !== "cancelled") return false;
      const by = String(b.cancelledBy || "").toLowerCase();
      if (by && by !== "partner" && by !== "technician") return false;
      const ms = toDateMs(b.updatedAt || b.createdAt);
      return ms === 0 || (ms >= startMs && ms <= endMs);
    })
    .sort((a, b) => toDateMs(b.updatedAt || b.createdAt) - toDateMs(a.updatedAt || a.createdAt));

  const cancelCount = cancelledInCycle.length;
  const cancelTier: PartnerRankTier =
    cancelCount <= RANK_THRESHOLDS.gold.cancellationsMax
      ? "Gold"
      : cancelCount <= RANK_THRESHOLDS.silver.cancellationsMax
        ? "Silver"
        : cancelCount <= RANK_THRESHOLDS.bronze.cancellationsMax
          ? "Bronze"
          : "Starter";

  // 3. Peak & Weekend unavailable hours marked in Calendar (excluding booked jobs & valid 75/yr break days)
  const {
    peakDayHours,
    weekendDayHours,
    peakUnavailableHours,
    weekendUnavailableHours,
    peakTier,
    weekendTier,
    availabilityRank,
  } = calculateAvailabilityBreakdown(busySlotsByDate, startKey, endKey, partnerDoc);

  // 4. Revisit error %
  const deliveredInCycle = bookings.filter((b) => {
    const st = String(b.status || "").toLowerCase();
    if (st !== "completed") return false;
    const ms = toDateMs(b.completedAt || b.updatedAt || b.createdAt);
    return ms === 0 || (ms >= startMs && ms <= endMs);
  });
  const completedInCycle = deliveredInCycle.length;
  const revisitBookings = deliveredInCycle.filter((b) => Boolean(b.isRevisit));
  const revisitCount = revisitBookings.length;
  const revisitPct =
    completedInCycle > 0
      ? Math.round((revisitCount / completedInCycle) * 1000) / 10
      : 0;
  const revisitTier: PartnerRankTier =
    revisitPct <= RANK_THRESHOLDS.gold.revisitErrorMax
      ? "Gold"
      : revisitPct <= RANK_THRESHOLDS.silver.revisitErrorMax
        ? "Silver"
        : revisitPct <= RANK_THRESHOLDS.bronze.revisitErrorMax
          ? "Bronze"
          : "Starter";

  // Weakest metric governs overall rank
  const currentRank = weakerRankTier([
    ratingTier,
    cancelTier,
    peakTier,
    weekendTier,
    revisitTier,
  ]);

  // Active threshold tier shown on TargetScreen metric cards (Starter aims for Bronze)
  const activeThresholdTier: "gold" | "silver" | "bronze" =
    currentRank === "Gold"
      ? "gold"
      : currentRank === "Silver"
        ? "silver"
        : "bronze";
  const activeLimits = RANK_THRESHOLDS[activeThresholdTier];

  const nextRank: PartnerRankTier | null =
    currentRank === "Gold"
      ? null
      : currentRank === "Silver"
        ? "Gold"
        : currentRank === "Bronze"
          ? "Silver"
          : "Bronze";

  const motivationText =
    currentRank === "Gold"
      ? "You have achieved Gold Partner status with top priority leads!"
      : currentRank === "Silver"
        ? "Great consistency! You are one step away from reaching Gold Partner."
        : currentRank === "Bronze"
          ? "You have a chance to upgrade to Silver or Gold Partner this cycle!"
          : "Keep weekday peak & weekend unavailable hours under limits to regain Bronze rank.";

  const fmtDayLabel = (dk: string) =>
    parseDateKey(dk).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      weekday: "long",
    });

  const peakFormatted = formatHourNumber(peakUnavailableHours);
  const weekendFormatted = formatHourNumber(weekendUnavailableHours);
  const activeRankWord = activeThresholdTier;

  const metrics: TargetMetricSummary[] = [
    {
      id: "rating",
      title: "Rating",
      targetHint: `${activeLimits.ratingMin} ya usse upar rakhein`,
      displayValue: ratingCount > 0 ? ratingVal.toFixed(ratingVal % 1 === 0 ? 1 : 2) : "New",
      numericValue: ratingVal,
      unitLabel: ratingCount > 0 ? `${ratingVal.toFixed(2)} rating (${ratingCount} jobs)` : "No ratings yet",
      meetsBronze: ratingTier !== "Starter",
      meetsActiveRank: ratingCount === 0 || ratingVal >= activeLimits.ratingMin,
      achievedTier: ratingTier,
      goldLimitLabel: `Keep ${RANK_THRESHOLDS.gold.ratingMin} or above for Gold`,
      silverLimitLabel: `Keep ${RANK_THRESHOLDS.silver.ratingMin} or above for Silver`,
      bronzeLimitLabel: `Keep ${RANK_THRESHOLDS.bronze.ratingMin} or above for Bronze`,
      statusBanner:
        ratingCount === 0
          ? "Deliver quality doorstep service to collect verified 5-star customer reviews."
          : ratingVal >= activeLimits.ratingMin
            ? `Rating meets ${activeRankWord} rank limit`
            : `Rating is below ${activeRankWord} target (${activeLimits.ratingMin}+). Focus on SOP quality & punctuality.`,
      items: ratedReviews.map((r) => ({
        id: r.id,
        title: "Verified customer",
        subtitle: r.comment,
        value: String(r.rating),
        bookingId: r.bookingId,
      })),
      faqs: [
        {
          question: "Customer ki rating profile mein kab dikhne lagti hai?",
          answer: "Aapke profile mein dikhne mein 48 se 96 ghante lagte hain.",
        },
        {
          question: "Rating kaise calculate hoti hai?",
          answer: "We count the average rating from your last 50 rated jobs.",
        },
        {
          question: "Rating sudharne ke tips",
          answer:
            "• Always wear Repair Series uniform while delivering a job.\n• Arrive at the customer's location on time.\n• Use genuine and good quality products.\n• Follow all training SOPs during the job.",
        },
      ],
    },
    {
      id: "cancellations",
      title: "Cancellations",
      targetHint: `${activeLimits.cancellationsMax} ya usse neeche rakhein`,
      displayValue: String(cancelCount),
      numericValue: cancelCount,
      unitLabel: `${cancelCount} cancellation${cancelCount === 1 ? "" : "s"}`,
      meetsBronze: cancelTier !== "Starter",
      meetsActiveRank: cancelCount <= activeLimits.cancellationsMax,
      achievedTier: cancelTier,
      goldLimitLabel: `Keep ${RANK_THRESHOLDS.gold.cancellationsMax} or below for Gold`,
      silverLimitLabel: `Keep ${RANK_THRESHOLDS.silver.cancellationsMax} or below for Silver`,
      bronzeLimitLabel: `Keep ${RANK_THRESHOLDS.bronze.cancellationsMax} or below for Bronze`,
      statusBanner:
        cancelCount <= activeLimits.cancellationsMax
          ? `Cancellations are under ${activeRankWord} rank limit`
          : `Cancellations exceeded ${activeRankWord} rank limit (${activeLimits.cancellationsMax} max).`,
      items: cancelledInCycle.map((b) => ({
        id: b.id,
        title: formatCancelledDateTime(b),
        subtitle: b.customerName || b.serviceName || "Cancelled job",
        bookingId: b.id,
      })),
      faqs: [
        {
          question: "Cancel ki gayi jobs ko kam karna kyun zaroori hai?",
          answer:
            "Kam cancellations se aapki adhik kamai ke mauke badhaate hain aur aapki rank banaye rakhne mein madad hoti hai.",
        },
        {
          question: "Kaun si jobs ko cancellations ke roop mein gina jaata hai?",
          answer:
            "Partner dwara cancel ki gayi bookings ya customer doorstep par na pahunchne (no-show) wali jobs ko cancellation count mein gina jaata hai. Customer dwara cancel ki gayi bookings aapki rank par asar nahi daalti.",
        },
        {
          question: "Cancellations kam karne ke tips",
          answer:
            "• Apna Calendar pehle se update rakhein aur unavailable slots block kar dein.\n• Job accept karne se pehle date, time slot aur distance zaroor check karein.\n• Time par nikal kar customer ke doorstep par pahunchein.",
        },
      ],
    },
    {
      id: "peak_unavailable",
      title: "Peak unavailable hours",
      targetHint: `${activeLimits.peakUnavailableMax} ya usse neeche rakhein`,
      displayValue: peakFormatted,
      numericValue: peakUnavailableHours,
      unitLabel: `${peakFormatted} peak unavailable hours`,
      meetsBronze: peakTier !== "Starter",
      meetsActiveRank: peakUnavailableHours <= activeLimits.peakUnavailableMax,
      achievedTier: peakTier,
      goldLimitLabel: `Keep ${RANK_THRESHOLDS.gold.peakUnavailableMax} or below for Gold`,
      silverLimitLabel: `Keep ${RANK_THRESHOLDS.silver.peakUnavailableMax} or below for Silver`,
      bronzeLimitLabel: `Keep ${RANK_THRESHOLDS.bronze.peakUnavailableMax} or below for Bronze`,
      statusBanner:
        peakUnavailableHours <= activeLimits.peakUnavailableMax
          ? `Peak unavailable hours are under ${activeRankWord} rank limit`
          : `Peak weekday unavailability exceeded ${activeRankWord} limit (${activeLimits.peakUnavailableMax}h). Open 9 AM–12 PM or 2 PM–5 PM slots.`,
      items: Object.entries(peakDayHours)
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([dk, hrs]) => ({
          id: dk,
          title: fmtDayLabel(dk),
          subtitle: "Weekday peak slot off-hours",
          value: `${formatHourNumber(hrs)} ${hrs === 1 ? "hour" : "hours"}`,
        })),
      faqs: [
        {
          question: "How is the weekday peak unavailable hours metric calculated?",
          answer:
            "It counts the hours marked as unavailable in the weekday slots marked as peak slot (9 AM-12 PM & 2 PM-5 PM). This is calculated for all days from start of tier cycle to end of tier cycle.",
        },
      ],
    },
    {
      id: "weekend_unavailable",
      title: "Weekend unavailable hours",
      targetHint: `${activeLimits.weekendUnavailableMax} ya usse neeche rakhein`,
      displayValue: weekendFormatted,
      numericValue: weekendUnavailableHours,
      unitLabel: `${weekendFormatted} weekend unavailable hours`,
      meetsBronze: weekendTier !== "Starter",
      meetsActiveRank: weekendUnavailableHours <= activeLimits.weekendUnavailableMax,
      achievedTier: weekendTier,
      goldLimitLabel: `Keep ${RANK_THRESHOLDS.gold.weekendUnavailableMax} or below for Gold`,
      silverLimitLabel: `Keep ${RANK_THRESHOLDS.silver.weekendUnavailableMax} or below for Silver`,
      bronzeLimitLabel: `Keep ${RANK_THRESHOLDS.bronze.weekendUnavailableMax} or below for Bronze`,
      statusBanner:
        weekendUnavailableHours <= activeLimits.weekendUnavailableMax
          ? `Unavailable hours are under ${activeRankWord} rank limit`
          : `Weekend unavailability exceeded ${activeRankWord} limit (${activeLimits.weekendUnavailableMax}h). Stay available on Sat/Sun to protect your rank.`,
      items: Object.entries(weekendDayHours)
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([dk, hrs]) => ({
          id: dk,
          title: fmtDayLabel(dk),
          subtitle: "Weekend slot off-hours",
          value: `${formatHourNumber(hrs)} ${hrs === 1 ? "hour" : "hours"}`,
        })),
      faqs: [
        {
          question: "How are your weekend unavailable hours counted?",
          answer:
            "These are total hours you marked as unavailable across Saturdays and Sundays in the current tier cycle.",
        },
      ],
    },
    {
      id: "revisit_error",
      title: "Revisit error %",
      targetHint: `${activeLimits.revisitErrorMax}% ya usse neeche rakhein`,
      displayValue: `${revisitPct}%`,
      numericValue: revisitPct,
      unitLabel: `${revisitPct}% revisit error`,
      meetsBronze: revisitTier !== "Starter",
      meetsActiveRank: revisitPct <= activeLimits.revisitErrorMax,
      achievedTier: revisitTier,
      goldLimitLabel: `Keep ${RANK_THRESHOLDS.gold.revisitErrorMax}% or below for Gold`,
      silverLimitLabel: `Keep ${RANK_THRESHOLDS.silver.revisitErrorMax}% or below for Silver`,
      bronzeLimitLabel: `Keep ${RANK_THRESHOLDS.bronze.revisitErrorMax}% or below for Bronze`,
      statusBanner:
        revisitPct <= activeLimits.revisitErrorMax
          ? `Revisit errors are under ${activeRankWord} rank limit`
          : `Revisit ratio exceeded ${activeRankWord} target (${activeLimits.revisitErrorMax}%). Double-check repairs before marking a job completed.`,
      items: revisitBookings.map((b) => ({
        id: b.id,
        title: b.serviceName || "Revisit Job",
        subtitle: b.scheduledDate || "Follow-up visit",
        value: "Revisit",
        bookingId: b.id,
      })),
      faqs: [
        {
          question: "How is Revisit % calculated?",
          answer:
            "Percentage of your delivered jobs in this cycle that needed a repeat warranty/revisit follow-up.",
        },
      ],
    },
  ];

  // Build real past ranks history from Firestore partnerDoc.rankHistory + current cycle
  const rawHistory = Array.isArray((partnerDoc as any)?.rankHistory)
    ? ((partnerDoc as any).rankHistory as Array<Record<string, unknown>>)
    : [];

  const historicalItems: PastRankCycleItem[] = rawHistory
    .map((entry, idx) => ({
      id: String(entry.id || `hist-${idx}`),
      rank: normalizeRankTier(entry.rank || entry.tier),
      periodLabel: String(entry.periodLabel || entry.cycleLabel || entry.range || "Past cycle"),
      isCurrent: Boolean(entry.isCurrent),
      rating: entry.rating != null ? Number(entry.rating) : null,
      cancellations: entry.cancellations != null ? Number(entry.cancellations) : null,
      peakUnavailableHours:
        entry.peakUnavailableHours != null ? Number(entry.peakUnavailableHours) : null,
      weekendUnavailableHours:
        entry.weekendUnavailableHours != null ? Number(entry.weekendUnavailableHours) : null,
      revisitErrorPct: entry.revisitErrorPct != null ? Number(entry.revisitErrorPct) : null,
    }))
    .filter((entry) => entry.periodLabel && !entry.isCurrent);

  const currentCycleItem: PastRankCycleItem = {
    id: `current-${startKey}`,
    rank: currentRank,
    periodLabel: `${dFormatShort(start)} - present`,
    isCurrent: true,
    rating: ratingCount > 0 ? Number(ratingVal.toFixed(2)) : null,
    cancellations: cancelCount,
    peakUnavailableHours,
    weekendUnavailableHours,
    revisitErrorPct: revisitPct,
  };

  const pastRanks: PastRankCycleItem[] = [currentCycleItem, ...historicalItems];
  const lifetimeRankCounts = {
    bronze: pastRanks.filter((r) => r.rank === "Bronze").length,
    silver: pastRanks.filter((r) => r.rank === "Silver").length,
    gold: pastRanks.filter((r) => r.rank === "Gold").length,
  };

  return {
    cycleLabel,
    nextReviewLabel,
    currentRank,
    activeThresholdTier,
    availabilityRank,
    peakTier,
    weekendTier,
    peakUnavailableHours,
    weekendUnavailableHours,
    nextRank,
    motivationText,
    metrics,
    recentRatings,
    ratedReviews,
    pendingRatingsCount,
    completedInCycle,
    revisitCount,
    pastRanks,
    lifetimeRankCounts,
  };
}
