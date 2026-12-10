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

export const RANK_LIMITS = {
  weekdayPeak: { gold: 24, silver: 30, bronze: 36 },
  weekend: { gold: 16, silver: 21, bronze: 31 },
} as const;

export interface TargetMetricSummary {
  id: TargetMetricId;
  title: string;
  targetHint: string;
  displayValue: string;
  numericValue: number;
  unitLabel: string;
  meetsBronze: boolean;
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
  availabilityRank: PartnerRankTier;
  peakTier: PartnerRankTier;
  weekendTier: PartnerRankTier;
  peakUnavailableHours: number;
  weekendUnavailableHours: number;
  nextRank: PartnerRankTier | null;
  motivationText: string;
  metrics: TargetMetricSummary[];
  recentRatings: number[];
  completedInCycle: number;
  revisitCount: number;
}

const PEAK_SLOT_SET = new Set(PARTNER_DAY_SLOTS.filter((s) => s.isPeak).map((s) => s.slotIndex));

function toDateMs(raw: any): number {
  if (!raw) return 0;
  if (typeof raw === "object" && typeof raw.seconds === "number") return raw.seconds * 1000;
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
      : new Date(now.getFullYear(), now.getMonth(), 27, 23, 59, 59);

  const fmtShort = (d: Date) =>
    d.toLocaleDateString("en-IN", { day: "2-digit", month: "long" });
  return {
    start,
    end,
    startKey: formatDateKey(start),
    endKey: formatDateKey(end),
    cycleLabel: `${fmtShort(start)} - ${fmtShort(end)}`,
    nextReviewLabel: dFormatShort(end),
  };
}

function dFormatShort(d: Date): string {
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

export function tierRankOrder(t: PartnerRankTier): number {
  if (t === "Gold") return 3;
  if (t === "Silver") return 2;
  if (t === "Bronze") return 1;
  return 0;
}

export function weakerRankTier(tiers: PartnerRankTier[]): PartnerRankTier {
  const min = Math.min(...tiers.map(tierRankOrder));
  if (min >= 3) return "Gold";
  if (min === 2) return "Silver";
  if (min === 1) return "Bronze";
  return "Starter";
}

export function rankForWeekdayPeakHours(hours: number): PartnerRankTier {
  if (hours <= RANK_LIMITS.weekdayPeak.gold) return "Gold";
  if (hours <= RANK_LIMITS.weekdayPeak.silver) return "Silver";
  if (hours <= RANK_LIMITS.weekdayPeak.bronze) return "Bronze";
  return "Starter";
}

export function rankForWeekendHours(hours: number): PartnerRankTier {
  if (hours <= RANK_LIMITS.weekend.gold) return "Gold";
  if (hours <= RANK_LIMITS.weekend.silver) return "Silver";
  if (hours <= RANK_LIMITS.weekend.bronze) return "Bronze";
  return "Starter";
}

export function calculateAvailabilityBreakdown(
  busySlotsByDate: Record<string, Record<number, BusySlotRecord>>,
  startKey?: string,
  endKey?: string,
) {
  const window = getCycleWindow();
  const sKey = startKey || window.startKey;
  const eKey = endKey || window.endKey;

  const peakDayHours: Record<string, number> = {};
  const weekendDayHours: Record<string, number> = {};
  let peakUnavailableHours = 0;
  let weekendUnavailableHours = 0;

  for (const [dateKey, slotMap] of Object.entries(busySlotsByDate)) {
    if (dateKey < sKey || dateKey > eKey) continue;
    const dateObj = parseDateKey(dateKey);
    const dayOfWeek = dateObj.getDay(); // 0=Sun, 6=Sat
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

    for (const rec of Object.values(slotMap)) {
      if (hasCustomerBookingInSlot(rec)) continue; // Customer bookings do not penalize availability rank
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

  // 1. Rating (new partners with 0 ratings are not penalized below Gold on availability metrics)
  const ratedBookings = bookings.filter((b) => Number(b.customerRating ?? b.rating ?? 0) > 0);
  const hasDocRating = Number(partnerDoc?.ratingCount || 0) > 0 && Number(partnerDoc?.rating || 0) > 0;
  const avgFromBookings =
    ratedBookings.length > 0
      ? ratedBookings.reduce((sum, b) => sum + Number(b.customerRating ?? b.rating ?? 0), 0) /
        ratedBookings.length
      : 0;
  const ratingVal = hasDocRating
    ? Number(partnerDoc?.rating || 0)
    : avgFromBookings > 0
      ? Math.round(avgFromBookings * 10) / 10
      : 0;
  const ratingCount = Math.max(Number(partnerDoc?.ratingCount || 0), ratedBookings.length);
  const recentRatings = ratedBookings
    .slice(0, 10)
    .map((b) => Math.round(Number(b.customerRating ?? b.rating ?? 5) * 10) / 10);

  const ratingTier: PartnerRankTier =
    ratingCount === 0
      ? "Gold"
      : ratingVal >= 4.8
        ? "Gold"
        : ratingVal >= 4.7
          ? "Silver"
          : ratingVal >= 4.6
            ? "Bronze"
            : "Starter";

  // 2. Cancellations in cycle
  const cancelledInCycle = bookings.filter((b) => {
    const st = String(b.status || "").toLowerCase();
    if (st !== "cancelled") return false;
    const by = String(b.cancelledBy || "").toLowerCase();
    if (by && by !== "partner" && by !== "technician") return false;
    const ms = toDateMs(b.updatedAt || b.createdAt);
    return ms === 0 || (ms >= startMs && ms <= endMs);
  });
  const cancelCount = cancelledInCycle.length;
  const cancelTier: PartnerRankTier =
    cancelCount <= 2 ? "Gold" : cancelCount <= 3 ? "Silver" : cancelCount <= 5 ? "Bronze" : "Starter";

  // 3. Peak & Weekend unavailable hours marked in Calendar (excluding booked customer jobs)
  const {
    peakDayHours,
    weekendDayHours,
    peakUnavailableHours,
    weekendUnavailableHours,
    peakTier,
    weekendTier,
    availabilityRank,
  } = calculateAvailabilityBreakdown(busySlotsByDate, startKey, endKey);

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
    revisitPct <= 4 ? "Gold" : revisitPct <= 6 ? "Silver" : revisitPct <= 9 ? "Bronze" : "Starter";

  // Weakest metric governs overall rank
  const currentRank = weakerRankTier([
    ratingTier,
    cancelTier,
    peakTier,
    weekendTier,
    revisitTier,
  ]);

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

  const metrics: TargetMetricSummary[] = [
    {
      id: "rating",
      title: "Rating",
      targetHint: "Keep 4.6 or above",
      displayValue: ratingCount > 0 ? ratingVal.toFixed(1) : "New",
      numericValue: ratingVal,
      unitLabel: ratingCount > 0 ? `${ratingVal.toFixed(1)} rating (${ratingCount} jobs)` : "No ratings yet",
      meetsBronze: ratingTier !== "Starter",
      achievedTier: ratingTier,
      goldLimitLabel: "Keep 4.8 or above for Gold",
      silverLimitLabel: "Keep 4.7 or above for Silver",
      bronzeLimitLabel: "Keep 4.6 or above for Bronze",
      statusBanner:
        ratingCount === 0
          ? "Deliver quality doorstep service to collect verified 5-star customer reviews."
          : ratingTier !== "Starter"
            ? "Customer rating meets partner quality standards"
            : "Rating is below Bronze target. Focus on SOP quality & arrival punctuality.",
      items: ratedBookings.slice(0, 10).map((b) => ({
        id: b.id,
        title: b.serviceName || "Completed Service",
        subtitle: b.scheduledDate || "Completed job",
        value: `★ ${Number(b.customerRating ?? b.rating ?? 5).toFixed(1)}`,
        bookingId: b.id,
      })),
      faqs: [
        {
          question: "When does a customer's rating reflect on my profile?",
          answer: "Verified customer ratings update automatically after job completion and settlement.",
        },
        {
          question: "How is my partner rating calculated?",
          answer: "We compute the average of customer ratings across your recent rated Repair Series jobs.",
        },
      ],
    },
    {
      id: "cancellations",
      title: "Cancellations",
      targetHint: "Keep 5 or below",
      displayValue: String(cancelCount),
      numericValue: cancelCount,
      unitLabel: `${cancelCount} cancellation${cancelCount === 1 ? "" : "s"}`,
      meetsBronze: cancelTier !== "Starter",
      achievedTier: cancelTier,
      goldLimitLabel: "Keep 2 or below for Gold",
      silverLimitLabel: "Keep 3 or below for Silver",
      bronzeLimitLabel: "Keep 5 or below for Bronze",
      statusBanner:
        cancelTier !== "Starter"
          ? `Cancellations are under ${cancelTier.toLowerCase()} rank limit`
          : "Cancellations exceed rank threshold. Only decline/cancel in genuine emergencies.",
      items: cancelledInCycle.map((b) => ({
        id: b.id,
        title: `${b.scheduledDate || "Recent"} · ${b.scheduledTime || ""}`,
        subtitle: b.customerName || b.serviceName || "Cancelled job",
        bookingId: b.id,
      })),
      faqs: [
        {
          question: "Why is minimizing cancellations important?",
          answer:
            "Lower cancellations keep customers confident in Repair Series and boost your priority for high-value jobs.",
        },
      ],
    },
    {
      id: "peak_unavailable",
      title: "Peak unavailable hours",
      targetHint: "Keep 36 or below",
      displayValue: peakFormatted,
      numericValue: peakUnavailableHours,
      unitLabel: `${peakFormatted} peak unavailable hours`,
      meetsBronze: peakTier !== "Starter",
      achievedTier: peakTier,
      goldLimitLabel: "Keep 24 or below for Gold",
      silverLimitLabel: "Keep 30 or below for Silver",
      bronzeLimitLabel: "Keep 36 or below for Bronze",
      statusBanner:
        peakTier !== "Starter"
          ? `Peak unavailable hours are under ${peakTier.toLowerCase()} rank limit`
          : "Peak weekday unavailability exceeded Bronze limit (36h). Open 9 AM-12 PM or 2 PM-5 PM slots.",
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
      targetHint: "Keep 31 or below",
      displayValue: weekendFormatted,
      numericValue: weekendUnavailableHours,
      unitLabel: `${weekendFormatted} weekend unavailable hours`,
      meetsBronze: weekendTier !== "Starter",
      achievedTier: weekendTier,
      goldLimitLabel: "Keep 16 or below for Gold",
      silverLimitLabel: "Keep 21 or below for Silver",
      bronzeLimitLabel: "Keep 31 or below for Bronze",
      statusBanner:
        weekendTier !== "Starter"
          ? `Unavailable hours are under ${weekendTier.toLowerCase()} rank limit`
          : "Weekend unavailability exceeded Bronze limit (31h). Stay available on Sat/Sun to protect your rank.",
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
      targetHint: "Keep 9% or below",
      displayValue: `${revisitPct}%`,
      numericValue: revisitPct,
      unitLabel: `${revisitPct}% revisit error`,
      meetsBronze: revisitTier !== "Starter",
      achievedTier: revisitTier,
      goldLimitLabel: "Keep 4% or below for Gold",
      silverLimitLabel: "Keep 6% or below for Silver",
      bronzeLimitLabel: "Keep 9% or below for Bronze",
      statusBanner:
        revisitTier !== "Starter"
          ? `Revisit errors are under ${revisitTier.toLowerCase()} rank limit`
          : "Revisit ratio exceeded target. Double-check repairs before marking a job completed.",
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

  return {
    cycleLabel,
    nextReviewLabel,
    currentRank,
    availabilityRank,
    peakTier,
    weekendTier,
    peakUnavailableHours,
    weekendUnavailableHours,
    nextRank,
    motivationText,
    metrics,
    recentRatings,
    completedInCycle,
    revisitCount,
  };
}
