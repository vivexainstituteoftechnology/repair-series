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
