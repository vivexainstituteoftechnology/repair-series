/**
 * Slot visibility — ported from User App `bookingAllocationService.js` + `bookingSlots.js`.
 * Availability comes ONLY from `technicians/{id}/busySlots` (status: busy), not bookings.
 */

import type { BookingSlotDef, DynamicSlotOption } from "@/lib/booking/slots";
import {
  generateDurationSlots,
  isTimeWindowPastForDate,
} from "@/lib/booking/slots";
import {
  doBufferedWindowsConflict,
  doIntervalsOverlap,
  normalizeSchedulingSettings,
  resolveTechnicianWorkingWindowMin,
  type SchedulingSettings,
} from "@/lib/booking/scheduling";
import {
  BOOKING_SLOT_START_HOUR_BY_INDEX,
  getIndiaDateKeyForDate,
  getSlotIndicesForTimeWindow,
  isTimeWindowPastIst,
  slotStartHourFromIndex,
} from "@/lib/booking/technician-slots";
import { technicianMatchesPartnerServices } from "@/lib/booking/partnerServices";
import type { TechnicianDoc } from "@/lib/booking/types";
import { getTechnicianLatLng, haversineDistanceKm } from "@/lib/geo";

export type BookedWindowEntry = {
  bookingId?: string;
  startMin?: number;
  endMin?: number;
  durationMinutes?: number;
  bufferMinutes?: number;
};

export type BusySlotEntry = {
  id?: string;
  date?: string;
  slotIndex?: number;
  status?: string;
  source?: string;
  reason?: string;
  bookingId?: string;
  bookedWindows?: BookedWindowEntry[];
};

/** `yyyy-MM-dd` in local timezone — matches User App `formatLocalDateKey`. */
export function formatLocalDateKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function isPastDateKey(dateStr: string, now = new Date()): boolean {
  const trimmed = String(dateStr ?? "").trim();
  if (!trimmed) return true;
  return trimmed < getIndiaDateKeyForDate(now);
}

/** IST wall-clock past check — aligned across browser & backend dispatch. */
export function isSlotPastForDate(
  dateStr: string,
  slotIndex: number,
  now = new Date(),
): boolean {
  const idx = Number(slotIndex);
  if (!Number.isInteger(idx) || idx < 1) return true;
  const h = slotStartHourFromIndex(idx);
  return isTimeWindowPastIst(dateStr, h * 60, now.getTime());
}

export function isSlotPast(dateKey: string, slot: BookingSlotDef): boolean {
  return isSlotPastForDate(dateKey, slot.slotIndex);
}

export function getBusySlotDocumentId(dateStr: string, slotIndex: number): string {
  return `${dateStr}_${Number(slotIndex)}`;
}

function categoryIdsFromUnknown(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item === "string" || typeof item === "number") {
      const s = String(item).trim();
      if (s) ids.push(s);
      continue;
    }
    if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      const s = String(rec.id ?? rec.categoryId ?? "").trim();
      if (s) ids.push(s);
    }
  }
  return ids;
}

/** Matches User App `techMatchesCategory` and structured `services` blocks. */
export function techMatchesCategory(
  data: Record<string, unknown>,
  categoryId: string,
): boolean {
  const c = String(categoryId ?? "").trim();
  if (!c) return false;
  const single = String(data.categoryId ?? "").trim();
  if (single && single === c) return true;
  const primary = String(data.primaryCategoryId ?? "").trim();
  if (primary && primary === c) return true;
  const fromIds = categoryIdsFromUnknown(data.categoryIds);
  if (fromIds.some((x) => x === c)) return true;
  const fromCats = categoryIdsFromUnknown(data.categories);
  if (fromCats.some((x) => x === c)) return true;
  if (Array.isArray(data.services)) {
    for (const block of data.services) {
      if (!block || typeof block !== "object") continue;
      const b = block as Record<string, unknown>;
      if (String(b.categoryId ?? "").trim() === c) return true;
      if (categoryIdsFromUnknown(b.categories).some((x) => x === c)) return true;
    }
  }
  return false;
}

export function fetchTechniciansMatchingCategory(
  technicians: TechnicianDoc[],
  categoryId: string,
  serviceTypeId = "",
  serviceCategoryId = "",
): TechnicianDoc[] {
  const c = String(categoryId ?? "").trim();
  const typeId = String(serviceTypeId ?? "").trim();
  const scId = String(serviceCategoryId ?? "").trim();
  if (!c) return [];
  return technicians.filter((t) => {
    const data = t as unknown as Record<string, unknown>;
    if (!techMatchesCategory(data, c)) return false;
    return technicianMatchesPartnerServices(data, c, typeId, scId);
  });
}

function normalizeVerificationStatus(data: Record<string, unknown>): string {
  const alt = data.verificationStatus ?? data.accountStatus;
  if (alt != null && String(alt).trim() !== "") {
    return String(alt).trim().toLowerCase();
  }
  const st = String(data.status ?? "").trim().toLowerCase();
  if (st === "pending" || st === "active" || st === "rejected" || st === "inactive") {
    return st;
  }
  if (st === "approved") return "active";
  // Shift values such as Available/Busy/Offline must not be treated as account lifecycle.
  return "";
}

function isBlockedAccountLifecycle(status: string): boolean {
  return (
    status === "rejected" ||
    status === "pending" ||
    status === "under_review" ||
    status === "incomplete" ||
    status === "inactive" ||
    status === "suspended"
  );
}

/**
 * Approval/KYC only. Slot freedom comes from busySlots, not shiftStatus.
 * Admin approve writes verificationStatus: "approved" and accountStatus: "active".
 */
export function isPartnerAssignable(tech: TechnicianDoc | Record<string, unknown>): boolean {
  const data = tech as unknown as Record<string, unknown>;
  if (!tech || data.suspended === true) return false;
  const kycStatus = String(
    (data.kyc as { status?: string } | undefined)?.status ?? "",
  )
    .trim()
    .toLowerCase();
  if (kycStatus && kycStatus !== "approved") return false;
  const accountStatus = normalizeVerificationStatus(data);
  if (isBlockedAccountLifecycle(accountStatus)) return false;
  if (accountStatus !== "active" && accountStatus !== "approved") return false;
  return true;
}

/** Rank eligible partners by distance. There is no km cap. Missing coords never hide a partner. */
export function partnerWithinServiceRadius(
  tech: TechnicianDoc | Record<string, unknown>,
  userLat: number,
  userLng: number,
): boolean {
  const data = tech as Record<string, unknown>;
  const radiusRaw = Number(data.serviceRadius ?? data.radiusKm ?? data.serviceRadiusKm ?? 0);
  if (!Number.isFinite(radiusRaw) || radiusRaw <= 0) return true;
  const ulat = Number(userLat);
  const ulng = Number(userLng);
  if (!Number.isFinite(ulat) || !Number.isFinite(ulng)) return true;
  const { lat, lng } = getTechnicianLatLng(data);
  if (lat == null || lng == null) return true;
  return haversineDistanceKm(ulat, ulng, lat, lng) <= radiusRaw;
}

export function rankPartnersByDistance(
  technicians: TechnicianDoc[],
  userLat: number,
  userLng: number,
): TechnicianDoc[] {
  const ulat = Number(userLat);
  const ulng = Number(userLng);
  const canRank = Number.isFinite(ulat) && Number.isFinite(ulng);

  return technicians
    .filter((tech) => isPartnerAssignable(tech))
    .filter((tech) => partnerWithinServiceRadius(tech, userLat, userLng))
    .map((tech) => {
      const { lat, lng } = getTechnicianLatLng(
        tech as unknown as Record<string, unknown>,
      );
      const hasLoc = lat != null && lng != null;
      return {
        tech,
        distanceKm:
          canRank && hasLoc
            ? haversineDistanceKm(ulat, ulng, lat, lng)
            : Number.POSITIVE_INFINITY,
      };
    })
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .map((row) => row.tech);
}

/** @deprecated Use rankPartnersByDistance. radiusKm is ignored. */
export function filterWithinRadiusKm(
  technicians: TechnicianDoc[],
  userLat: number,
  userLng: number,
  _radiusKm?: number,
): TechnicianDoc[] {
  return rankPartnersByDistance(technicians, userLat, userLng);
}

function isSlotBusyEntry(entry: BusySlotEntry | null | undefined): boolean {
  if (!entry) return false;
  return String(entry.status ?? "").toLowerCase() === "busy";
}

function busyEntryForSlot(
  busyDocs: BusySlotEntry[],
  dateKey: string,
  slotIndex: number,
): BusySlotEntry | null {
  const docId = getBusySlotDocumentId(dateKey, slotIndex);
  const match =
    busyDocs.find((d) => d.id === docId) ??
    busyDocs.find(
      (d) =>
        String(d.date ?? "") === dateKey && Number(d.slotIndex) === slotIndex,
    );
  return match ?? null;
}

export type SlotVisibilityDebug = {
  dateKey: string;
  categoryId: string;
  radiusKm: number;
  userLat: number;
  userLng: number;
  categoryMatchCount: number;
  eligibleCount: number;
  pastFiltered: number;
  fullyBusy: number;
  visibleCount: number;
};

export function doesBusyEntryBlockWindow(
  entry: BusySlotEntry | null | undefined,
  reqStartMin?: number,
  reqEndMin?: number,
  ignoreBookingId?: string | null,
  reqBufferMinutes = 0,
  defaultExistingBufferMinutes = 0,
): boolean {
  if (!entry || !isSlotBusyEntry(entry)) return false;
  const ignoreId = String(ignoreBookingId ?? "").trim();
  const windows = Array.isArray(entry.bookedWindows) ? entry.bookedWindows : [];
  if (
    windows.length > 0 &&
    reqStartMin != null &&
    reqEndMin != null &&
    Number.isFinite(reqStartMin) &&
    Number.isFinite(reqEndMin)
  ) {
    return windows.some((w) => {
      if (!w) return false;
      const wBid = String(w.bookingId ?? "").trim();
      if (ignoreId && wBid === ignoreId) return false;
      const ws = Number(w.startMin);
      const we = Number(w.endMin);
      if (!Number.isFinite(ws) || !Number.isFinite(we)) return true;
      const wBuf =
        w.bufferMinutes != null && Number.isFinite(Number(w.bufferMinutes))
          ? Number(w.bufferMinutes)
          : defaultExistingBufferMinutes;
      return doBufferedWindowsConflict(
        reqStartMin,
        reqEndMin,
        reqBufferMinutes,
        ws,
        we,
        wBuf,
      );
    });
  }
  const existingBid = String(entry.bookingId ?? "").trim();
  if (ignoreId && existingBid === ignoreId) return false;
  if (
    reqStartMin != null &&
    reqEndMin != null &&
    Number.isFinite(reqStartMin) &&
    Number.isFinite(reqEndMin)
  ) {
    let slotIdx = Number(entry.slotIndex);
    if (!Number.isFinite(slotIdx) && entry.id && entry.id.includes("_")) {
      slotIdx = Number(entry.id.split("_")[1]);
    }
    if (Number.isFinite(slotIdx) && slotIdx >= 1) {
      const slotStart = slotStartHourFromIndex(slotIdx) * 60;
      const slotEnd = slotStart + 60;
      const isManualBlock =
        !existingBid &&
        (String(entry.source ?? "") === "partner_calendar" ||
          String(entry.reason ?? "") !== "booking");
      if (isManualBlock) {
        return doIntervalsOverlap(reqStartMin, reqEndMin, slotStart, slotEnd);
      }
      return doBufferedWindowsConflict(
        reqStartMin,
        reqEndMin,
        reqBufferMinutes,
        slotStart,
        slotEnd,
        defaultExistingBufferMinutes,
      );
    }
  }
  return true;
}

export type RequiredCategoryGroup = {
  categoryId: string;
  serviceTypeId?: string;
  serviceCategoryId?: string;
};

export type SlotStatusItem = DynamicSlotOption & {
  availability: "available" | "booked" | "past" | "unavailable";
};

function busyDocsForDate(busyDocs: BusySlotEntry[], dateKey: string): BusySlotEntry[] {
  return busyDocs.filter((d) => {
    const dDate = String(d.date ?? "").trim() || String(d.id ?? "").split("_")[0] || "";
    return dDate === dateKey && isSlotBusyEntry(d);
  });
}

function countDistinctBookingsForDate(
  dayDocs: BusySlotEntry[],
  ignoreBookingId?: string | null,
): number {
  const ignoreId = String(ignoreBookingId ?? "").trim();
  const ids = new Set<string>();
  for (const row of dayDocs) {
    const windows = Array.isArray(row.bookedWindows) ? row.bookedWindows : [];
    if (windows.length > 0) {
      for (const w of windows) {
        const bid = String(w?.bookingId ?? "").trim();
        if (bid && bid !== ignoreId) ids.add(bid);
      }
      continue;
    }
    const bid = String(row.bookingId ?? "").trim();
    if (bid && bid !== ignoreId) ids.add(bid);
  }
  return ids.size;
}

export function partnerFreeForWindow(
  busyDocs: BusySlotEntry[],
  dateKey: string,
  touchedIndices: number[],
  startMin: number,
  endMin: number,
  ignoreBookingId?: string | null,
  options?: {
    reqBufferMinutes?: number;
    maximumDailyBookings?: number;
    tech?: TechnicianDoc | null;
    workingHours?: { startHour: number; endHour: number };
  },
): boolean {
  const techWindow = resolveTechnicianWorkingWindowMin(
    options?.tech as unknown as Record<string, unknown> | undefined,
    options?.workingHours,
  );
  if (startMin < techWindow.startMin || endMin > techWindow.endMin) {
    return false;
  }

  const dayDocs = busyDocsForDate(busyDocs, dateKey);
  const maxDaily = Number(options?.maximumDailyBookings ?? 0);
  if (maxDaily > 0 && countDistinctBookingsForDate(dayDocs, ignoreBookingId) >= maxDaily) {
    return false;
  }

  const buf = Math.max(0, Number(options?.reqBufferMinutes ?? 0) || 0);
  if (buf > 0) {
    for (const row of dayDocs) {
      if (doesBusyEntryBlockWindow(row, startMin, endMin, ignoreBookingId, buf, buf)) {
        return false;
      }
    }
    return true;
  }

  for (const idx of touchedIndices) {
    const row = busyEntryForSlot(busyDocs, dateKey, idx);
    if (doesBusyEntryBlockWindow(row, startMin, endMin, ignoreBookingId, 0, 0)) {
      return false;
    }
  }
  return true;
}

export function computeDurationSlotsAvailability(params: {
  categoryId: string;
  serviceTypeId?: string;
  serviceCategoryId?: string;
  requiredGroups?: RequiredCategoryGroup[];
  durationMinutes?: number;
  userLat: number;
  userLng: number;
  dateKey: string;
  radiusKm: number;
  allTechnicians: TechnicianDoc[];
  busyByTech: Record<string, BusySlotEntry[]>;
  scheduling?: Partial<SchedulingSettings> | null;
  now?: Date;
}): { slots: DynamicSlotOption[]; allSlots: SlotStatusItem[]; debug: SlotVisibilityDebug } {
  const {
    categoryId,
    serviceTypeId,
    serviceCategoryId,
    requiredGroups,
    durationMinutes = 60,
    userLat,
    userLng,
    dateKey,
    radiusKm,
    allTechnicians,
    busyByTech,
    now,
  } = params;

  const sched = normalizeSchedulingSettings(
    (params.scheduling as Record<string, unknown> | undefined) || undefined,
  );

  const groups: RequiredCategoryGroup[] =
    Array.isArray(requiredGroups) && requiredGroups.length > 0
      ? requiredGroups.filter((g) => String(g.categoryId || "").trim())
      : categoryId
        ? [{ categoryId, serviceTypeId, serviceCategoryId }]
        : [];

  const groupTechPools = groups.map((g) => {
    const catMatch = fetchTechniciansMatchingCategory(
      allTechnicians,
      g.categoryId,
      g.serviceTypeId ?? "",
      g.serviceCategoryId ?? "",
    );
    return rankPartnersByDistance(catMatch, userLat, userLng);
  });

  const primaryIds = groupTechPools[0]?.map((t) => t.id) ?? [];
  const generated = generateDurationSlots(durationMinutes, {
    stepMinutes: sched.slotIntervalMinutes,
    workStartHour: sched.workingHours.startHour,
    workEndHour: sched.workingHours.endHour,
  });

  const debug: SlotVisibilityDebug = {
    dateKey,
    categoryId,
    radiusKm,
    userLat,
    userLng,
    categoryMatchCount: groupTechPools[0]?.length ?? 0,
    eligibleCount: primaryIds.length,
    pastFiltered: 0,
    fullyBusy: 0,
    visibleCount: 0,
  };

  const hasAllEligible =
    Boolean(dateKey) && groupTechPools.length > 0 && groupTechPools.every((pool) => pool.length > 0);

  if (!hasAllEligible) {
    const allSlots: SlotStatusItem[] = generated.map((def) => {
      const past =
        Boolean(dateKey) &&
        isTimeWindowPastForDate(dateKey, def.startMin, now, sched.minAdvanceBookingMinutes);
      if (past) debug.pastFiltered += 1;
      return {
        ...def,
        availability: past ? "past" : "unavailable",
      };
    });
    return { slots: [], allSlots, debug };
  }

  const slots: DynamicSlotOption[] = [];
  const allSlots: SlotStatusItem[] = [];

  for (const def of generated) {
    if (isTimeWindowPastForDate(dateKey, def.startMin, now, sched.minAdvanceBookingMinutes)) {
      debug.pastFiltered += 1;
      allSlots.push({ ...def, availability: "past" });
      continue;
    }

    const touched = def.touchedSlotIndices.length
      ? def.touchedSlotIndices
      : getSlotIndicesForTimeWindow(def.startMin, def.endMin);

    const allGroupsCovered = groupTechPools.every((pool) =>
      pool.some((t) =>
        partnerFreeForWindow(
          busyByTech[t.id] ?? [],
          dateKey,
          touched,
          def.startMin,
          def.endMin,
          null,
          {
            reqBufferMinutes: sched.travelBufferMinutes,
            maximumDailyBookings: sched.maximumDailyBookings,
            tech: t,
            workingHours: sched.workingHours,
          },
        ),
      ),
    );

    if (allGroupsCovered) {
      slots.push({ ...def, availability: "available" });
      allSlots.push({ ...def, availability: "available" });
    } else {
      debug.fullyBusy += 1;
      allSlots.push({ ...def, availability: "booked" });
    }
  }

  debug.visibleCount = slots.length;
  return { slots, allSlots, debug };
}

/**
 * Matches User App `getVisibleSlotsForDate` slot list (busySlots + optional duration window).
 */
export function computeVisibleSlots(params: {
  categoryId: string;
  serviceTypeId?: string;
  serviceCategoryId?: string;
  durationMinutes?: number;
  requiredGroups?: RequiredCategoryGroup[];
  userLat: number;
  userLng: number;
  dateKey: string;
  radiusKm: number;
  allTechnicians: TechnicianDoc[];
  busyByTech: Record<string, BusySlotEntry[]>;
  scheduling?: Partial<SchedulingSettings> | null;
  now?: Date;
}): { slots: BookingSlotDef[]; debug: SlotVisibilityDebug } {
  const { slots, debug } = computeDurationSlotsAvailability(params);
  return { slots, debug };
}

export function isSlotStillAvailable(params: {
  categoryId: string;
  serviceTypeId?: string;
  serviceCategoryId?: string;
  durationMinutes?: number;
  startMin?: number;
  endMin?: number;
  touchedSlotIndices?: number[];
  ignoreBookingId?: string | null;
  userLat: number;
  userLng: number;
  dateStr: string;
  slotIndex: number;
  radiusKm: number;
  allTechnicians: TechnicianDoc[];
  busyByTech: Record<string, BusySlotEntry[]>;
  scheduling?: Partial<SchedulingSettings> | null;
}): boolean {
  const sched = normalizeSchedulingSettings(
    (params.scheduling as Record<string, unknown> | undefined) || undefined,
  );
  const idx = Number(params.slotIndex);
  const mappedHour = BOOKING_SLOT_START_HOUR_BY_INDEX[idx];
  const fallbackHour = mappedHour != null ? mappedHour : slotStartHourFromIndex(idx);
  const reqStartMin =
    params.startMin != null && Number.isFinite(params.startMin)
      ? params.startMin
      : fallbackHour * 60;
  const dur = Number(params.durationMinutes) > 0 ? Number(params.durationMinutes) : 60;
  const reqEndMin =
    params.endMin != null && Number.isFinite(params.endMin)
      ? params.endMin
      : Number.isFinite(reqStartMin)
        ? reqStartMin + dur
        : NaN;

  if (
    !Number.isFinite(reqStartMin) ||
    !Number.isFinite(reqEndMin) ||
    reqEndMin <= reqStartMin ||
    reqStartMin < sched.workingHours.startHour * 60 ||
    reqEndMin > sched.workingHours.endHour * 60
  ) {
    return false;
  }

  if (
    isPastDateKey(params.dateStr) ||
    isTimeWindowPastForDate(params.dateStr, reqStartMin, new Date(), sched.minAdvanceBookingMinutes)
  ) {
    return false;
  }

  const eligible = rankPartnersByDistance(
    fetchTechniciansMatchingCategory(
      params.allTechnicians,
      params.categoryId,
      params.serviceTypeId ?? "",
      params.serviceCategoryId ?? "",
    ),
    params.userLat,
    params.userLng,
  );
  if (!eligible.length) return false;

  const touched =
    Array.isArray(params.touchedSlotIndices) && params.touchedSlotIndices.length > 0
      ? params.touchedSlotIndices
      : getSlotIndicesForTimeWindow(reqStartMin, reqEndMin);

  for (const tech of eligible) {
    if (
      partnerFreeForWindow(
        params.busyByTech[tech.id] ?? [],
        params.dateStr,
        touched,
        reqStartMin,
        reqEndMin,
        params.ignoreBookingId,
        {
          reqBufferMinutes: sched.travelBufferMinutes,
          maximumDailyBookings: sched.maximumDailyBookings,
          tech,
          workingHours: sched.workingHours,
        },
      )
    ) {
      return true;
    }
  }
  return false;
}
