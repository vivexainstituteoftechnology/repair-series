import type { BookingDoc } from "@/lib/booking/types";

export const DASHBOARD_TABS = [
  {
    key: "all",
    label: "All",
    statuses: ["new", "pending", "upcoming", "accepted", "assigned", "partnerontheway", "onway", "arrived", "inprogress", "started", "processing", "paused", "completed", "cancelled", "canceled"],
  },
  {
    key: "upcoming",
    label: "Upcoming",
    statuses: ["new", "pending", "upcoming"],
  },
  {
    key: "assigned",
    label: "Assigned",
    statuses: ["assigned", "accepted"],
  },
  {
    key: "on_the_way",
    label: "On The Way",
    statuses: ["partnerontheway", "onway", "arrived"],
  },
  {
    key: "in_progress",
    label: "In Progress",
    statuses: ["inprogress", "started", "processing", "paused"],
  },
  {
    key: "completed",
    label: "Completed",
    statuses: ["completed"],
  },
  {
    key: "cancelled",
    label: "Cancelled",
    statuses: ["cancelled", "canceled"],
  },
] as const;

export type DashboardTabKey = (typeof DASHBOARD_TABS)[number]["key"];

export function normalizeStatus(status: unknown): string {
  return String(status ?? "pending")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "");
}

export function normalizeLifecycleStatus(booking: Pick<BookingDoc, "lifecycleStatus"> | null | undefined): string {
  return String(booking?.lifecycleStatus ?? "")
    .trim()
    .toUpperCase();
}

export function getStatusLabel(status: unknown): string {
  const s = normalizeStatus(status);
  if (s === "new" || s === "pending" || s === "upcoming") return "Confirmed";
  if (s === "accepted") return "Accepted";
  if (s === "assigned") return "Partner Assigned";
  if (s === "partnerontheway" || s === "onway") return "On The Way";
  if (s === "arrived" || s === "partnerarrived") return "Partner Arrived";
  if (s === "paused") return "Paused";
  if (s === "inprogress" || s === "started") return "Service Started";
  if (s === "completed") return "Completed";
  if (s === "cancelled" || s === "canceled") return "Cancelled";
  return String(status ?? "Confirmed");
}

export function getEffectiveBookingStatusLabel(
  booking: Pick<BookingDoc, "status" | "lifecycleStatus" | "arrivalVerified"> | null | undefined,
): string {
  if (!booking) return "Confirmed";
  const st = normalizeStatus(booking.status);
  const lc = normalizeLifecycleStatus(booking);
  if (st === "completed" || st === "cancelled" || st === "canceled" || st === "inprogress" || st === "started" || st === "paused") {
    return getStatusLabel(booking.status);
  }
  if (lc === "PARTNER_ARRIVED" || booking.arrivalVerified) return "Partner Arrived";
  if (lc === "PARTNER_ON_THE_WAY") return "On The Way";
  return getStatusLabel(booking.status);
}

export function getStatusColor(status: unknown): string {
  const s = normalizeStatus(status);
  if (s === "completed") return "bg-green-100 text-green-800";
  if (s === "cancelled" || s === "canceled") return "bg-red-100 text-red-800";
  if (s === "paused") return "bg-purple-100 text-purple-800";
  if (s === "inprogress" || s === "started") return "bg-blue-100 text-blue-800";
  if (s === "assigned" || s === "accepted") return "bg-purple-100 text-purple-800";
  if (s === "partnerontheway" || s === "onway" || s === "arrived" || s === "partnerarrived") {
    return "bg-indigo-100 text-indigo-800";
  }
  return "bg-amber-100 text-amber-800";
}

export function getEffectiveBookingStatusColor(
  booking: Pick<BookingDoc, "status" | "lifecycleStatus" | "arrivalVerified"> | null | undefined,
): string {
  if (!booking) return getStatusColor("pending");
  const st = normalizeStatus(booking.status);
  const lc = normalizeLifecycleStatus(booking);
  if (st === "completed" || st === "cancelled" || st === "canceled" || st === "inprogress" || st === "started" || st === "paused") {
    return getStatusColor(booking.status);
  }
  if (lc === "PARTNER_ARRIVED" || lc === "PARTNER_ON_THE_WAY" || booking.arrivalVerified) {
    return getStatusColor("partnerontheway");
  }
  return getStatusColor(booking.status);
}

export function bookingMatchesDashboardTab(
  booking: Pick<BookingDoc, "status" | "lifecycleStatus" | "arrivalVerified">,
  tabKey: DashboardTabKey,
): boolean {
  if (tabKey === "all") return true;
  const st = normalizeStatus(booking.status);
  const lc = normalizeLifecycleStatus(booking);
  const isEnRoute = lc === "PARTNER_ON_THE_WAY" || lc === "PARTNER_ARRIVED" || Boolean(booking.arrivalVerified);

  if (tabKey === "on_the_way") {
    return (
      st === "partnerontheway" ||
      st === "onway" ||
      st === "arrived" ||
      ((st === "assigned" || st === "accepted") && isEnRoute)
    );
  }
  if (tabKey === "assigned") {
    return (st === "assigned" || st === "accepted") && !isEnRoute;
  }

  const tab = DASHBOARD_TABS.find((t) => t.key === tabKey);
  if (!tab) return true;
  return (tab.statuses as readonly string[]).includes(st);
}

export type TimelineStep = {
  key: string;
  label: string;
  done: boolean;
  active: boolean;
  at?: Date | null;
};

type TsLike = { toDate?: () => Date } | undefined;

export function getBookingTimeline(booking: BookingDoc): TimelineStep[] {
  const status = normalizeStatus(booking.status);
  const lc = normalizeLifecycleStatus(booking);
  const rec = booking as unknown as {
    onTheWayAt?: TsLike;
    arrivedAt?: TsLike;
    jobStartedAt?: TsLike;
  };

  const created = booking.createdAt?.toDate?.() ?? null;
  const assigned =
    booking.assignedAt?.toDate?.() ??
    (booking.technicianId ? created : null);
  const onTheWay =
    rec.onTheWayAt?.toDate?.() ??
    rec.arrivedAt?.toDate?.() ??
    booking.arrivalVerifiedAt?.toDate?.() ??
    null;
  const started =
    rec.jobStartedAt?.toDate?.() ??
    booking.serviceStartedAt?.toDate?.() ??
    null;
  const completed = booking.completedAt?.toDate?.() ?? null;

  const hasTech = Boolean(booking.technicianId);
  const hasArrived =
    Boolean(booking.arrivalVerified) ||
    lc === "PARTNER_ARRIVED" ||
    Boolean(rec.arrivedAt);
  const isOnTheWay =
    lc === "PARTNER_ON_THE_WAY" ||
    hasArrived ||
    status === "partnerontheway" ||
    status === "onway" ||
    Boolean(rec.onTheWayAt);
  const isStarted =
    status === "inprogress" ||
    status === "started" ||
    lc === "JOB_STARTED" ||
    Boolean(rec.jobStartedAt) ||
    Boolean(booking.serviceStartedAt);
  const isCompleted = status === "completed" || Boolean(booking.completedAt);
  const isCancelled = status === "cancelled" || status === "canceled";

  const steps: TimelineStep[] = [
    {
      key: "confirmed",
      label: "Booking Confirmed",
      done: Boolean(created),
      active: false,
      at: created,
    },
    {
      key: "finding_partner",
      label: "Finding Partner",
      done: hasTech && !isCancelled,
      active: !hasTech && !isCancelled,
      at: created,
    },
    {
      key: "partner_assigned",
      label: "Partner Assigned",
      done: hasTech && (isOnTheWay || hasArrived || isStarted || isCompleted) && !isCancelled,
      active: hasTech && !isOnTheWay && !hasArrived && !isStarted && !isCompleted && !isCancelled,
      at: assigned,
    },
    {
      key: "on_the_way",
      label: hasArrived && !isStarted && !isCompleted ? "Partner Arrived" : "Partner On The Way",
      done: (isStarted || isCompleted) && !isCancelled,
      active: (isOnTheWay || hasArrived) && !isStarted && !isCompleted && !isCancelled,
      at: onTheWay,
    },
    {
      key: "service_started",
      label: "Service Started",
      done: isCompleted && !isCancelled,
      active: isStarted && !isCompleted && !isCancelled,
      at: started,
    },
    {
      key: "completed",
      label: "Service Completed",
      done: isCompleted && !isCancelled,
      active: isCompleted && !isCancelled,
      at: completed,
    },
  ];

  if (isCancelled) {
    return steps.map((s) => ({ ...s, active: false }));
  }
  return steps;
}

export type CustomerFourStepResult = {
  cancelled: boolean;
  isVisitOnly: boolean;
  stageIndex: number; // 0 = Booked, 1 = Assigned, 2 = In Progress, 3 = Completed
  steps: Array<{
    key: "booked" | "assigned" | "in_progress" | "completed";
    label: string;
    done: boolean;
    active: boolean;
    at?: Date | null;
  }>;
};

function toJsDate(raw: unknown): Date | null {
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
  if (typeof raw === "object" && typeof (raw as { seconds?: number }).seconds === "number") {
    return new Date((raw as { seconds: number }).seconds * 1000);
  }
  return null;
}

/**
 * Simplified 4-step customer booking status timeline.
 * Keeps the backend 19-state lifecycleStatus intact and maps strictly for UI display:
 * 1. Booked  -> BOOKING_CREATED, FINDING_PARTNER, New, Pending
 * 2. Assigned -> PARTNER_ASSIGNED, PARTNER_ACCEPTED, PARTNER_ON_THE_WAY, PARTNER_ARRIVED, Assigned
 * 3. In Progress -> JOB_STARTED, DIAGNOSIS, ADDITIONAL_APPROVAL, WORK_IN_PROGRESS,
 *                   JOB_PAUSE_REQUESTED, JOB_PAUSED, WORK_COMPLETED, PAYMENT_PENDING,
 *                   InProgress, Started, Paused
 * 4. Completed -> COMPLETED, INVOICE_GENERATED, RATED, Completed (or terminal Visit Only badge)
 */
export function getCustomerFourStepTimeline(booking: BookingDoc): CustomerFourStepResult {
  const st = normalizeStatus(booking.status);
  const lc = normalizeLifecycleStatus(booking);
  const rec = booking as unknown as Record<string, unknown>;

  const cancelled = st === "cancelled" || st === "canceled" || lc === "CANCELLED";
  const isVisitOnly = st === "visitonly" || lc === "VISIT_ONLY";

  const completed =
    isVisitOnly ||
    st === "completed" ||
    lc === "COMPLETED" ||
    lc === "INVOICE_GENERATED" ||
    lc === "RATED";

  const inProgress =
    completed ||
    st === "inprogress" ||
    st === "started" ||
    st === "processing" ||
    st === "paused" ||
    lc === "JOB_STARTED" ||
    lc === "DIAGNOSIS" ||
    lc === "ADDITIONAL_APPROVAL" ||
    lc === "WORK_IN_PROGRESS" ||
    lc === "JOB_PAUSE_REQUESTED" ||
    lc === "JOB_PAUSED" ||
    lc === "WORK_COMPLETED" ||
    lc === "PAYMENT_PENDING";

  const assigned =
    inProgress ||
    Boolean(booking.technicianId) ||
    st === "assigned" ||
    st === "accepted" ||
    st === "partnerontheway" ||
    st === "onway" ||
    st === "arrived" ||
    st === "partnerarrived" ||
    lc === "PARTNER_ASSIGNED" ||
    lc === "PARTNER_ACCEPTED" ||
    lc === "PARTNER_ON_THE_WAY" ||
    lc === "PARTNER_ARRIVED";

  const stageIndex = completed ? 3 : inProgress ? 2 : assigned ? 1 : 0;

  return {
    cancelled,
    isVisitOnly,
    stageIndex,
    steps: [
      {
        key: "booked",
        label: "Booked",
        done: !cancelled && stageIndex >= 0,
        active: !cancelled && stageIndex === 0,
        at: toJsDate(booking.createdAt),
      },
      {
        key: "assigned",
        label: "Assigned",
        done: !cancelled && stageIndex >= 1,
        active: !cancelled && stageIndex === 1,
        at: toJsDate(booking.assignedAt ?? rec.partnerAcceptedAt),
      },
      {
        key: "in_progress",
        label: "In Progress",
        done: !cancelled && stageIndex >= 2,
        active: !cancelled && stageIndex === 2,
        at: toJsDate(rec.jobStartedAt ?? booking.serviceStartedAt),
      },
      {
        key: "completed",
        label: isVisitOnly ? "Visit Only" : "Completed",
        done: !cancelled && stageIndex >= 3,
        active: !cancelled && stageIndex === 3,
        at: toJsDate(booking.completedAt ?? rec.visitOnlyClosedAt),
      },
    ],
  };
}
