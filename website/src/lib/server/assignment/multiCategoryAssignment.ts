import { FieldValue, Timestamp, type Firestore } from "firebase-admin/firestore";
import {
  fetchTechniciansMatchingCategory,
  rankPartnersByDistance,
} from "@/lib/booking/slot-allocation";
import { technicianMatchesPartnerServices } from "@/lib/booking/partnerServices";
import {
  DEFAULT_SCHEDULING_SETTINGS,
  resolveTechnicianWorkingWindowMin,
  type SchedulingSettings,
} from "@/lib/booking/scheduling";
import {
  buildSlotDocId,
  getWorkingHourSlotIndices,
  slotLabelFromIndex,
} from "@/lib/booking/technician-slots";
import type { TechnicianDoc } from "@/lib/booking/types";
import { ASSIGNMENT_STATUS, LIFECYCLE, partnerAutoAcceptedLifecycleFields } from "@/lib/booking/lifecycle";
import {
  groupBookingItemsByCategory,
  normalizeBookingItems,
  type NormalizedBookingItem,
} from "@/lib/server/assignment/bookingItems";
import {
  buildBusySlotPayload,
  countDistinctDailyBookingsFromRows,
  doesBusySlotBlockWindow,
} from "@/lib/server/assignment/busySlots";

export type PartnerAssignmentRow = {
  partnerId: string;
  categoryId: string;
  serviceItems: string[];
  serviceTypeIds?: string[];
  serviceCategoryIds?: string[];
  status: "ASSIGNED" | "OFFERED" | "ACCEPTED" | "DECLINED";
  assignedAt?: FirebaseFirestore.Timestamp;
  acceptedAt?: FirebaseFirestore.Timestamp;
  distanceKm?: number;
};

function partnerEligibleForItem(
  tech: Record<string, unknown>,
  item: NormalizedBookingItem,
): boolean {
  return technicianMatchesPartnerServices(
    tech,
    item.categoryId,
    item.serviceTypeId,
    item.serviceCategoryId,
  );
}

function partnerEligibleForGroup(tech: Record<string, unknown>, items: NormalizedBookingItem[]): boolean {
  return items.every((item) => partnerEligibleForItem(tech, item));
}

function rankEligibleForGroup(
  technicians: TechnicianDoc[],
  items: NormalizedBookingItem[],
  userLat: number,
  userLng: number,
  excluded: Set<string>,
) {
  const categoryId = items[0]?.categoryId || "";
  const serviceTypeId = items[0]?.serviceTypeId || "";
  const serviceCategoryId = items[0]?.serviceCategoryId || "";
  const base = fetchTechniciansMatchingCategory(
    technicians,
    categoryId,
    serviceTypeId,
    serviceCategoryId,
  ).filter((t) => !excluded.has(t.id));
  const filtered = base.filter((t) =>
    partnerEligibleForGroup(t as unknown as Record<string, unknown>, items),
  );
  return rankPartnersByDistance(filtered, userLat, userLng);
}

function mergeGroupIntoRow(row: PartnerAssignmentRow, group: { categoryId: string; items: NormalizedBookingItem[] }) {
  row.serviceItems = [
    ...new Set([...row.serviceItems, ...group.items.map((i) => i.itemId)]),
  ];
  row.serviceTypeIds = [
    ...new Set([
      ...(row.serviceTypeIds || []),
      ...group.items.map((i) => i.serviceTypeId).filter(Boolean),
    ]),
  ];
  row.serviceCategoryIds = [
    ...new Set([
      ...(row.serviceCategoryIds || []),
      ...group.items.map((i) => i.serviceCategoryId).filter(Boolean),
    ]),
  ];
  if (!row.categoryId) row.categoryId = group.categoryId;
}

/** Greedy plan: reuse partner across category groups when eligible; else nearest eligible per group. */
export function planMultiCategoryAssignments(params: {
  booking: Record<string, unknown>;
  technicians: TechnicianDoc[];
  userLat: number;
  userLng: number;
  excludeTechnicianIds?: string[];
}): PartnerAssignmentRow[] | null {
  const items = normalizeBookingItems(params.booking);
  if (!items.length) return null;

  const groups = groupBookingItemsByCategory(items);
  const excluded = new Set(
    (params.excludeTechnicianIds || []).map((id) => String(id || "").trim()).filter(Boolean),
  );
  const assignments: PartnerAssignmentRow[] = [];

  for (const group of groups) {
    let merged = false;
    for (const row of assignments) {
      const tech = params.technicians.find((t) => t.id === row.partnerId);
      if (!tech) continue;
      if (!partnerEligibleForGroup(tech as unknown as Record<string, unknown>, group.items)) {
        continue;
      }
      mergeGroupIntoRow(row, group);
      merged = true;
      break;
    }
    if (merged) continue;

    const ranked = rankEligibleForGroup(
      params.technicians,
      group.items,
      params.userLat,
      params.userLng,
      excluded,
    );
    if (!ranked.length) return null;

    const pick = ranked[0]!;
    const dist =
      typeof (pick as { distanceKm?: number }).distanceKm === "number"
        ? (pick as { distanceKm?: number }).distanceKm
        : undefined;
    assignments.push({
      partnerId: pick.id,
      categoryId: group.categoryId,
      serviceItems: group.items.map((i) => i.itemId),
      serviceTypeIds: [...new Set(group.items.map((i) => i.serviceTypeId).filter(Boolean))],
      serviceCategoryIds: [
        ...new Set(group.items.map((i) => i.serviceCategoryId).filter(Boolean)),
      ],
      status: "ACCEPTED",
      assignedAt: Timestamp.now(),
      acceptedAt: Timestamp.now(),
      ...(dist != null ? { distanceKm: dist } : {}),
    });
  }

  return assignments.length ? assignments : null;
}

export type MultiAssignResult = {
  partnerAssignments: PartnerAssignmentRow[];
  primaryTechnicianId: string | null;
  primaryTechnicianName: string;
  primaryTechnicianPhone: string;
};

/** Firestore rejects FieldValue.serverTimestamp() inside array elements. */
export function partnerAssignmentsForFirestore(rows: PartnerAssignmentRow[]): PartnerAssignmentRow[] {
  const now = Timestamp.now();
  return rows.map((row) => ({
    ...row,
    status: row.status === "ASSIGNED" || row.status === "OFFERED" ? "ACCEPTED" : row.status,
    assignedAt: row.assignedAt instanceof Timestamp ? row.assignedAt : now,
    acceptedAt: row.acceptedAt instanceof Timestamp ? row.acceptedAt : now,
  }));
}

export function technicianPhone(data: Record<string, unknown>): string {
  const candidates = [data.phone, data.mobile, data.contactNumber, data.phoneNumber];
  const hit = candidates.find((value) => value != null && String(value).trim() !== "");
  return hit != null ? String(hit).trim() : "";
}

/** Lock slots for each unique partner in plan and persist partnerAssignments. */
export async function commitMultiCategoryAssignments(params: {
  db: Firestore;
  bookingRef: FirebaseFirestore.DocumentReference;
  bookingId: string;
  technicians: TechnicianDoc[];
  partnerAssignments: PartnerAssignmentRow[];
  dateKey: string;
  slotLabel: string;
  reserved: number[];
  startMin?: number;
  endMin?: number;
  durationMinutes?: number;
  scheduling?: SchedulingSettings;
}): Promise<MultiAssignResult | null> {
  const uniquePartners = [...new Set(params.partnerAssignments.map((a) => a.partnerId))];
  const sched = params.scheduling ?? DEFAULT_SCHEDULING_SETTINGS;
  const dayIndices = [
    ...new Set([
      ...getWorkingHourSlotIndices(
        Math.min(8, sched.workingHours.startHour),
        Math.max(18, sched.workingHours.endHour),
      ),
      ...params.reserved,
    ]),
  ];
  let result: MultiAssignResult | null = null;

  await params.db.runTransaction(async (tx) => {
    const busyPartners: string[] = [];
    const existingByKey = new Map<string, Record<string, unknown> | undefined>();

    for (const partnerId of uniquePartners) {
      const techDoc = params.technicians.find((t) => t.id === partnerId) as
        | Record<string, unknown>
        | undefined;
      if (
        params.startMin != null &&
        params.endMin != null &&
        Number.isFinite(params.startMin) &&
        Number.isFinite(params.endMin)
      ) {
        const partnerWin = resolveTechnicianWorkingWindowMin(techDoc, sched.workingHours);
        if (params.startMin < partnerWin.startMin || params.endMin > partnerWin.endMin) {
          busyPartners.push(partnerId);
          continue;
        }
      }

      const dayRefs = dayIndices.map((index) =>
        params.db.doc(`technicians/${partnerId}/busySlots/${buildSlotDocId(params.dateKey, index)}`),
      );
      const daySnaps = await tx.getAll(...dayRefs);
      const dayRows: Array<Record<string, unknown> | undefined> = [];
      let blocked = false;
      for (let i = 0; i < dayIndices.length; i++) {
        const idx = dayIndices[i]!;
        const snap = daySnaps[i];
        const row = snap.exists ? (snap.data() as Record<string, unknown>) : undefined;
        existingByKey.set(`${partnerId}:${idx}`, row);
        dayRows.push(row);
        if (
          doesBusySlotBlockWindow(
            row,
            params.bookingId,
            params.startMin,
            params.endMin,
            sched.travelBufferMinutes,
            sched.travelBufferMinutes,
          )
        ) {
          blocked = true;
        }
      }
      if (
        !blocked &&
        sched.maximumDailyBookings > 0 &&
        countDistinctDailyBookingsFromRows(dayRows, params.bookingId) >= sched.maximumDailyBookings
      ) {
        blocked = true;
      }
      if (blocked) {
        busyPartners.push(partnerId);
      }
    }

    if (busyPartners.length > 0) {
      throw Object.assign(new Error("ALL_TECHS_BUSY"), {
        code: "ALL_TECHS_BUSY",
        status: 409,
        busyPartnerIds: busyPartners,
      });
    }

    for (const partnerId of uniquePartners) {
      for (const index of params.reserved) {
        const ref = params.db.doc(
          `technicians/${partnerId}/busySlots/${buildSlotDocId(params.dateKey, index)}`,
        );
        tx.set(
          ref,
          buildBusySlotPayload({
            dateKey: params.dateKey,
            slotIndex: index,
            slotLabel: index === params.reserved[0] ? params.slotLabel : slotLabelFromIndex(index),
            bookingId: params.bookingId,
            existingRow: existingByKey.get(`${partnerId}:${index}`),
            startMin: params.startMin,
            endMin: params.endMin,
            durationMinutes: params.durationMinutes,
            bufferMinutes: sched.travelBufferMinutes,
            createdAt: FieldValue.serverTimestamp(),
          }),
        );
      }
    }

    const primary = params.partnerAssignments[0];
    const primaryTech = primary
      ? params.technicians.find((t) => t.id === primary.partnerId)
      : null;
    const primaryData = (primaryTech || {}) as unknown as Record<string, unknown>;
    const phone = technicianPhone(primaryData);

    const partnerAssignments = partnerAssignmentsForFirestore(params.partnerAssignments);
    tx.update(params.bookingRef, {
      ...multiAssignBookingPatch({
        partnerAssignments,
        primaryTechnicianId: primary?.partnerId || null,
        primaryTechnicianName: String(primaryData.name ?? "").trim(),
        primaryTechnicianPhone: phone,
      }),
      scheduledSlotDate: params.dateKey,
      scheduledSlotLabel: params.slotLabel,
      scheduledSlotIndex: params.reserved[0],
      reservedSlotIndices: params.reserved,
      ...(params.startMin != null ? { scheduledStartMin: params.startMin } : {}),
      ...(params.endMin != null ? { scheduledEndMin: params.endMin } : {}),
      ...(params.durationMinutes != null ? { durationMinutes: params.durationMinutes } : {}),
      travelBufferMinutes: sched.travelBufferMinutes,
    });

    result = {
      partnerAssignments,
      primaryTechnicianId: primary?.partnerId || null,
      primaryTechnicianName: String(primaryData.name ?? "").trim(),
      primaryTechnicianPhone: phone,
    };
  });

  return result;
}

export function multiAssignBookingPatch(result: {
  partnerAssignments: PartnerAssignmentRow[];
  primaryTechnicianId: string | null;
  primaryTechnicianName: string;
  primaryTechnicianPhone: string;
}) {
  const multiPartner = result.partnerAssignments.length > 1;
  return {
    status: "Assigned",
    technicianId: result.primaryTechnicianId,
    technicianName: result.primaryTechnicianName,
    ...(result.primaryTechnicianPhone ? { technicianPhone: result.primaryTechnicianPhone } : {}),
    ...partnerAutoAcceptedLifecycleFields(),
    assignmentOfferedAt: FieldValue.serverTimestamp(),
    assignmentRespondedAt: FieldValue.serverTimestamp(),
    partnerAssignments: result.partnerAssignments,
    multiPartner,
    updatedAt: FieldValue.serverTimestamp(),
  };
}

export function shouldUseMultiCategoryEngine(booking: Record<string, unknown>): boolean {
  const items = normalizeBookingItems(booking);
  if (items.length <= 1) return false;
  const groups = groupBookingItemsByCategory(items);
  return groups.length >= 1 && items.length > 1;
}
