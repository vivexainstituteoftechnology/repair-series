import { FieldValue, Timestamp, type Firestore } from "firebase-admin/firestore";
import { getAdminDbVerified } from "@/lib/firebase/admin";
import { assertBookingAccess, callerOwnsBooking, type ApiCaller } from "@/lib/server/auth";
import {
  fetchTechniciansMatchingCategory,
  isPartnerAssignable,
  isPastDateKey,
  isSlotPastForDate,
  rankPartnersByDistance,
} from "@/lib/booking/slot-allocation";
import {
  DEFAULT_SCHEDULING_SETTINGS,
  resolveTechnicianWorkingWindowMin,
  type SchedulingSettings,
} from "@/lib/booking/scheduling";
import {
  buildSlotDocId,
  getSlotIndicesForTimeWindow,
  getWorkingHourSlotIndices,
  slotLabelFromIndex,
  slotStartHourFromIndex,
} from "@/lib/booking/technician-slots";
import { isTimeWindowPastForDate } from "@/lib/booking/slots";
import { getBookingLatLng } from "@/lib/geo";
import type { TechnicianDoc } from "@/lib/booking/types";
import {
  commitMultiCategoryAssignments,
  planMultiCategoryAssignments,
  shouldUseMultiCategoryEngine,
} from "@/lib/server/assignment/multiCategoryAssignment";
import { normalizeBookingItems } from "@/lib/server/assignment/bookingItems";
import {
  buildBusySlotPayload,
  countDistinctDailyBookingsFromRows,
  doesBusySlotBlockWindow,
  releaseBookingBusySlotsTransactional,
} from "@/lib/server/assignment/busySlots";
import { loadServerSchedulingSettings } from "@/lib/server/assignment/schedulingConfig";
import { logAssignment, logAssignmentFailure } from "@/lib/server/assignment/assignmentLog";
import { sendBookingNotification } from "@/lib/notifications/send";
import { partnerAutoAcceptedLifecycleFields } from "@/lib/booking/lifecycle";
import { syncChatBookingAssignment } from "@/lib/server/chat-sync";

export type AssignMode = "nearest" | "specific" | "unassign";

export type AssignPartnerInput = {
  bookingId: string;
  mode: AssignMode;
  caller: ApiCaller;
  technicianId?: string;
  dateStr?: string;
  slotIndex?: number;
  slotLabel?: string;
  reservedSlotIndices?: number[];
  startMin?: number;
  endMin?: number;
  durationMinutes?: number;
  categoryId?: string;
  serviceTypeId?: string;
  serviceCategoryId?: string;
  userLat?: number;
  userLng?: number;
  excludeTechnicianIds?: string[];
};

export type AssignPartnerResult = {
  success: true;
  bookingId: string;
  technicianId: string | null;
  technicianName: string;
  status: string;
};

function fail(message: string, status: number, code?: string): never {
  throw Object.assign(new Error(message), { status, code });
}

function technicianPhone(data: Record<string, unknown>): string {
  const candidates = [data.phone, data.mobile, data.contactNumber, data.phoneNumber];
  const hit = candidates.find((value) => value != null && String(value).trim() !== "");
  return hit != null ? String(hit).trim() : "";
}

async function notifyPartnerAssigned(bookingId: string, booking: Record<string, unknown>, techId: string) {
  try {
    await sendBookingNotification({
      eventType: "assigned",
      bookingId,
      customerId: String(booking.customerId || ""),
      technicianId: techId,
      serviceName: String(booking.serviceName || ""),
      bookingCode: String(booking.bookingCode || ""),
      audience: "both",
    });
    const db = await getAdminDbVerified();
    const [freshBookingSnap, techSnap] = await Promise.all([
      db.doc(`bookings/${bookingId}`).get().catch(() => null),
      db.doc(`technicians/${techId}`).get().catch(() => null),
    ]);
    const freshBooking = (freshBookingSnap?.data() || booking) as Record<string, unknown>;
    const techData = (techSnap?.data() || {}) as Record<string, unknown>;
    void syncChatBookingAssignment({
      bookingId,
      customerId: String(freshBooking.customerId || booking.customerId || ""),
      customerName: String(freshBooking.customerName || booking.customerName || "Customer"),
      customerPhone: String(freshBooking.customerPhone || booking.customerPhone || ""),
      partnerId: techId,
      partnerName: String(techData.name || freshBooking.technicianName || "Partner"),
      partnerPhone: technicianPhone(techData) || String(freshBooking.technicianPhone || ""),
      serviceName: String(freshBooking.serviceName || booking.serviceName || ""),
      bookingStatus: String(freshBooking.status || "Assigned"),
    });
  } catch (err) {
    logAssignmentFailure({
      stage: "notify",
      bookingId,
      technicianId: techId,
      message: String((err as Error)?.message || "notify failed").slice(0, 160),
    });
  }
}


function slotIds(dateKey: string, slotIndex: number, extra?: number[]): number[] {
  const ids = new Set<number>();
  if (Number.isFinite(slotIndex) && slotIndex >= 1) ids.add(slotIndex);
  for (const value of extra || []) {
    const n = Number(value);
    if (Number.isFinite(n) && n >= 1) ids.add(n);
  }
  return [...ids];
}

async function releaseSlotsForBooking(
  db: Firestore,
  technicianId: string,
  bookingId: string,
  dateKey: string,
  indices: number[],
) {
  await releaseBookingBusySlotsTransactional(db, {
    technicianId,
    bookingId,
    dateStr: dateKey,
    slotIndices: indices,
  });
}

async function releasePreviousBookingSlotsAfterCommit(
  db: Firestore,
  params: {
    bookingId: string;
    booking: Record<string, unknown>;
    prevDateKey: string;
    prevIndices: number[];
    newTechIds: string[];
    newDateKey: string;
    newReserved: number[];
  },
) {
  const { bookingId, booking, prevDateKey, prevIndices, newTechIds, newDateKey, newReserved } = params;
  const prevPrimary = String(booking.technicianId || "").trim();
  const prevSet = new Set<string>(prevPrimary ? [prevPrimary] : []);
  if (Array.isArray(booking.partnerAssignments)) {
    for (const row of booking.partnerAssignments as Array<{ partnerId?: string }>) {
      const pid = String(row?.partnerId || "").trim();
      if (pid) prevSet.add(pid);
    }
  }
  const newTechSet = new Set(newTechIds.filter(Boolean));
  for (const prevTech of prevSet) {
    const indicesToRelease =
      prevDateKey === newDateKey && newTechSet.has(prevTech)
        ? prevIndices.filter((idx) => !newReserved.includes(idx))
        : prevIndices;
    if (prevDateKey === newDateKey && newTechSet.has(prevTech) && indicesToRelease.length === 0) {
      continue;
    }
    await releaseSlotsForBooking(db, prevTech, bookingId, prevDateKey, indicesToRelease).catch(
      () => undefined,
    );
  }
}

export async function assignPartner(input: AssignPartnerInput): Promise<AssignPartnerResult> {
  const bookingId = String(input.bookingId || "").trim();
  if (!bookingId) fail("Missing bookingId", 400, "INVALID_REQUEST");

  const db = await getAdminDbVerified();
  const [bookingSnap, scheduling] = await Promise.all([
    db.doc(`bookings/${bookingId}`).get(),
    loadServerSchedulingSettings(db),
  ]);
  const bookingRef = db.doc(`bookings/${bookingId}`);
  if (!bookingSnap.exists) fail("Booking not found", 404, "NOT_FOUND");
  const booking = (bookingSnap.data() || {}) as Record<string, unknown>;
  assertBookingAccess(input.caller, booking);

  const unsafe = ["Started", "InProgress", "In Progress", "Paused", "Completed", "Cancelled", "Canceled"];
  if (unsafe.includes(String(booking.status || ""))) {
    fail(`Cannot change assignment while booking status is ${booking.status}.`, 409, "UNSAFE_STATUS");
  }

  const prevDateKey = String(
    booking.scheduledSlotDate || booking.scheduleDateKey || booking.date || "",
  ).trim();
  const prevSlotIdx = Number(booking.scheduledSlotIndex ?? booking.scheduleSlotIndex ?? 0);
  const prevIndices = slotIds(
    prevDateKey,
    prevSlotIdx,
    Array.isArray(booking.reservedSlotIndices)
      ? (booking.reservedSlotIndices as number[])
      : undefined,
  );

  const dateKey = String(input.dateStr || prevDateKey || "").trim();
  const slotIndex = Number(
    input.slotIndex ?? booking.scheduledSlotIndex ?? booking.scheduleSlotIndex ?? 0,
  );
  const slotLabel =
    String(input.slotLabel || booking.scheduledSlotLabel || "").trim() ||
    (slotIndex ? slotLabelFromIndex(slotIndex) : "");
  const rawDuration = Number(input.durationMinutes ?? booking.durationMinutes ?? 60);
  const durationMinutes = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 60;
  const startMinRaw = input.startMin ?? booking.scheduledStartMin;
  const endMinRaw = input.endMin ?? booking.scheduledEndMin;
  const startMin =
    startMinRaw != null && Number.isFinite(Number(startMinRaw))
      ? Number(startMinRaw)
      : slotIndex >= 1
        ? slotStartHourFromIndex(slotIndex) * 60
        : undefined;
  const endMin =
    endMinRaw != null && Number.isFinite(Number(endMinRaw))
      ? Number(endMinRaw)
      : startMin != null
        ? startMin + durationMinutes
        : undefined;
  const windowIndices =
    startMin != null && endMin != null
      ? getSlotIndicesForTimeWindow(startMin, endMin)
      : [];
  const reserved = slotIds(
    dateKey,
    slotIndex,
    windowIndices.length
      ? windowIndices
      : input.reservedSlotIndices ||
          (Array.isArray(booking.reservedSlotIndices)
            ? (booking.reservedSlotIndices as number[])
            : undefined),
  );

  if (input.mode === "unassign") {
    if (input.caller.role !== "admin" && input.caller.role !== "internal") {
      fail("Not allowed", 403, "FORBIDDEN");
    }
    await releasePreviousBookingSlotsAfterCommit(db, {
      bookingId,
      booking,
      prevDateKey: prevDateKey || dateKey,
      prevIndices: prevIndices.length ? prevIndices : reserved,
      newTechIds: [],
      newDateKey: dateKey,
      newReserved: [],
    });
    await bookingRef.update({
      technicianId: null,
      technicianName: "",
      technicianPhone: FieldValue.delete(),
      status: "New",
      reservedSlotIndices: [],
      updatedAt: FieldValue.serverTimestamp(),
    });
    void syncChatBookingAssignment({
      bookingId,
      customerId: String(booking.customerId || ""),
      customerName: String(booking.customerName || "Customer"),
      customerPhone: String(booking.customerPhone || ""),
      partnerId: null,
      serviceName: String(booking.serviceName || ""),
      bookingStatus: "New",
    });
    return {
      success: true,
      bookingId,
      technicianId: null,
      technicianName: "",
      status: "New",
    };
  }

  if (!dateKey || !reserved.length) fail("Missing schedule slot", 400, "INVALID_REQUEST");
  const isReassignment =
    input.caller.role === "internal" ||
    Boolean(String(booking.technicianId || "").trim()) ||
    Number(booking.partnerAssignmentAttempts || 0) > 0;
  const minAdvanceMinutes = isReassignment ? 0 : scheduling.minAdvanceBookingMinutes;
  const isSlotPastCheck =
    startMin != null
      ? isTimeWindowPastForDate(dateKey, startMin, new Date(), minAdvanceMinutes)
      : reserved.some((index) => isSlotPastForDate(dateKey, index));
  if (isPastDateKey(dateKey) || isSlotPastCheck) {
    fail(
      minAdvanceMinutes > 0
        ? `Bookings must be scheduled at least ${minAdvanceMinutes} minutes in advance.`
        : "This time slot has already passed.",
      409,
      "PAST_SLOT",
    );
  }

  const globalWorkStartMin = scheduling.workingHours.startHour * 60;
  const globalWorkEndMin = scheduling.workingHours.endHour * 60;
  if (
    startMin != null &&
    endMin != null &&
    (startMin < globalWorkStartMin || endMin > globalWorkEndMin || endMin <= startMin)
  ) {
    fail(
      `Selected time slot falls outside working hours (${scheduling.workingHours.startHour}:00-${scheduling.workingHours.endHour}:00).`,
      400,
      "OUTSIDE_WORKING_HOURS",
    );
  }

  if (input.mode === "specific") {
    const technicianId = String(input.technicianId || "").trim();
    if (!technicianId) fail("Technician required", 400, "INVALID_REQUEST");
    await authorizeSpecificAssign(input.caller, booking, technicianId, db);
    return lockSpecificTechnician({
      db,
      bookingId,
      booking,
      technicianId,
      dateKey,
      slotLabel,
      slotIndex: reserved[0]!,
      reserved,
      startMin,
      endMin,
      durationMinutes,
      scheduling,
      prevDateKey: prevDateKey || dateKey,
      prevIndices,
    });
  }

  const ownsBooking = callerOwnsBooking(input.caller, booking);
  if (
    input.caller.role !== "admin" &&
    input.caller.role !== "internal" &&
    !ownsBooking &&
    input.caller.role !== "customer"
  ) {
    fail("Not allowed", 403, "FORBIDDEN");
  }

  const coords = getBookingLatLng(booking);
  const userLat = Number(input.userLat ?? coords.lat);
  const userLng = Number(input.userLng ?? coords.lng);
  const lineItemsForMeta = normalizeBookingItems(booking);
  const categoryId = String(
    input.categoryId || booking.categoryId || lineItemsForMeta[0]?.categoryId || "",
  ).trim();
  const serviceTypeId = String(
    input.serviceTypeId || booking.serviceTypeId || lineItemsForMeta[0]?.serviceTypeId || "",
  ).trim();
  const serviceCategoryId = String(
    input.serviceCategoryId ||
      booking.serviceCategoryId ||
      lineItemsForMeta[0]?.serviceCategoryId ||
      "",
  ).trim();
  if (!categoryId) fail("Missing booking category", 400, "INVALID_REQUEST");

  const techSnap = await db.collection("technicians").get();
  const technicians = techSnap.docs.map((docSnap) => ({
    id: docSnap.id,
    ...(docSnap.data() as object),
  })) as TechnicianDoc[];

  if (shouldUseMultiCategoryEngine(booking)) {
    const excludeList = [
      ...(input.excludeTechnicianIds || []).map((id) => String(id || "").trim()).filter(Boolean),
    ];
    for (let attempt = 0; attempt < 15; attempt++) {
      const plan = planMultiCategoryAssignments({
        booking,
        technicians,
        userLat,
        userLng,
        excludeTechnicianIds: excludeList,
      });
      if (!plan) {
        logAssignmentFailure({
          stage: "multi-plan",
          bookingId,
          attempt,
          excludedCount: excludeList.length,
          reason: "NO_ELIGIBLE_PARTNER",
        });
        fail("No partner is currently available for this slot.", 422, "NO_ELIGIBLE_PARTNER");
      }
      try {
        const committed = await commitMultiCategoryAssignments({
          db,
          bookingRef,
          bookingId,
          technicians,
          partnerAssignments: plan,
          dateKey,
          slotLabel,
          reserved,
          startMin,
          endMin,
          durationMinutes,
          scheduling,
        });
        if (!committed?.primaryTechnicianId) {
          throw Object.assign(new Error("ALL_TECHS_BUSY"), { code: "ALL_TECHS_BUSY", status: 409 });
        }
        await releasePreviousBookingSlotsAfterCommit(db, {
          bookingId,
          booking,
          prevDateKey: prevDateKey || dateKey,
          prevIndices,
          newTechIds: committed.partnerAssignments.map((p) => p.partnerId),
          newDateKey: dateKey,
          newReserved: reserved,
        });
        logAssignment({
          stage: "multi-success",
          bookingId,
          attempt,
          technicianId: committed.primaryTechnicianId,
          partnerCount: plan.length,
        });
        await notifyPartnerAssigned(bookingId, booking, committed.primaryTechnicianId);
        return {
          success: true,
          bookingId,
          technicianId: committed.primaryTechnicianId,
          technicianName: committed.primaryTechnicianName,
          status: "Assigned",
        };
      } catch (err) {
        const code = String((err as { code?: string }).code || "");
        if (code !== "ALL_TECHS_BUSY") throw err;
        const busyIds = Array.isArray((err as { busyPartnerIds?: string[] }).busyPartnerIds)
          ? (err as { busyPartnerIds: string[] }).busyPartnerIds
          : plan.map((r) => r.partnerId);
        for (const pid of busyIds) {
          if (pid && !excludeList.includes(pid)) excludeList.push(pid);
        }
        logAssignmentFailure({
          stage: "multi-busy-retry",
          bookingId,
          attempt,
          excludedPartners: busyIds,
        });
      }
    }
    fail("ALL_TECHS_BUSY", 409, "ALL_TECHS_BUSY");
  }

  const excluded = new Set(
    (input.excludeTechnicianIds || []).map((id) => String(id || "").trim()).filter(Boolean),
  );
  const eligible = rankPartnersByDistance(
    fetchTechniciansMatchingCategory(
      technicians,
      categoryId,
      serviceTypeId,
      serviceCategoryId,
    ),
    userLat,
    userLng,
  ).filter((tech) => !excluded.has(tech.id));
  if (!eligible.length) {
    logAssignmentFailure({
      stage: "eligible-empty",
      bookingId,
      categoryId,
      serviceTypeId,
      serviceCategoryId,
      technicianPool: technicians.length,
      reason: "NO_ELIGIBLE_PARTNER",
    });
    fail("No partner is currently available for this slot.", 422, "NO_ELIGIBLE_PARTNER");
  }

  logAssignment({
    stage: "eligible-ranked",
    bookingId,
    eligibleCount: eligible.length,
    topPartnerId: eligible[0]?.id,
    categoryId,
    dateKey,
    slotIndices: reserved,
  });

  const dayIndices = [
    ...new Set([
      ...getWorkingHourSlotIndices(
        Math.min(8, scheduling.workingHours.startHour),
        Math.max(18, scheduling.workingHours.endHour),
      ),
      ...reserved,
    ]),
  ];

  const assigned = await db.runTransaction(async (tx): Promise<AssignPartnerResult | null> => {
    for (const tech of eligible) {
      if (startMin != null && endMin != null) {
        const techWindow = resolveTechnicianWorkingWindowMin(
          tech as unknown as Record<string, unknown>,
          scheduling.workingHours,
        );
        if (startMin < techWindow.startMin || endMin > techWindow.endMin) {
          continue;
        }
      }

      const dayRefs = dayIndices.map((index) =>
        db.doc(`technicians/${tech.id}/busySlots/${buildSlotDocId(dateKey, index)}`),
      );
      const daySnaps = await tx.getAll(...dayRefs);
      const rowByIndex = new Map<number, Record<string, unknown> | undefined>();
      const dayRows: Array<Record<string, unknown> | undefined> = [];
      let blocked = false;
      for (let i = 0; i < dayIndices.length; i++) {
        const idx = dayIndices[i]!;
        const snap = daySnaps[i];
        const row = snap.exists ? (snap.data() as Record<string, unknown>) : undefined;
        rowByIndex.set(idx, row);
        dayRows.push(row);
        if (
          doesBusySlotBlockWindow(
            row,
            bookingId,
            startMin,
            endMin,
            scheduling.travelBufferMinutes,
            scheduling.travelBufferMinutes,
          )
        ) {
          blocked = true;
        }
      }
      if (blocked) continue;

      if (
        scheduling.maximumDailyBookings > 0 &&
        countDistinctDailyBookingsFromRows(dayRows, bookingId) >= scheduling.maximumDailyBookings
      ) {
        continue;
      }

      for (const index of reserved) {
        const ref = db.doc(`technicians/${tech.id}/busySlots/${buildSlotDocId(dateKey, index)}`);
        tx.set(
          ref,
          buildBusySlotPayload({
            dateKey,
            slotIndex: index,
            slotLabel: index === reserved[0] ? slotLabel : slotLabelFromIndex(index),
            bookingId,
            existingRow: rowByIndex.get(index),
            startMin,
            endMin,
            durationMinutes,
            bufferMinutes: scheduling.travelBufferMinutes,
            createdAt: FieldValue.serverTimestamp(),
          }),
        );
      }
      const phone = technicianPhone(tech as unknown as Record<string, unknown>);
      const lineItems = normalizeBookingItems(booking);
      tx.update(bookingRef, {
        status: "Assigned",
        technicianId: tech.id,
        technicianName: String(tech.name ?? "").trim() || "",
        ...(phone ? { technicianPhone: phone } : {}),
        scheduledSlotDate: dateKey,
        scheduledSlotLabel: slotLabel,
        scheduledSlotIndex: reserved[0],
        reservedSlotIndices: reserved,
        ...(startMin != null ? { scheduledStartMin: startMin } : {}),
        ...(endMin != null ? { scheduledEndMin: endMin } : {}),
        durationMinutes,
        travelBufferMinutes: scheduling.travelBufferMinutes,
        ...partnerAutoAcceptedLifecycleFields(),
        assignmentOfferedAt: FieldValue.serverTimestamp(),
        assignmentRespondedAt: FieldValue.serverTimestamp(),
        partnerAssignments: [
          {
            partnerId: tech.id,
            categoryId,
            serviceItems: lineItems.map((i) => i.itemId),
            serviceTypeIds: [...new Set(lineItems.map((i) => i.serviceTypeId).filter(Boolean))],
            serviceCategoryIds: [
              ...new Set(lineItems.map((i) => i.serviceCategoryId).filter(Boolean)),
            ],
            status: "ACCEPTED",
            assignedAt: Timestamp.now(),
            acceptedAt: Timestamp.now(),
          },
        ],
        multiPartner: false,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return {
        success: true,
        bookingId,
        technicianId: tech.id,
        technicianName: String(tech.name ?? "").trim() || "",
        status: "Assigned",
      };
    }
    return null;
  });

  if (!assigned) {
    logAssignmentFailure({
      stage: "all-busy",
      bookingId,
      eligibleCount: eligible.length,
      reason: "ALL_TECHS_BUSY",
    });
    fail("ALL_TECHS_BUSY", 409, "ALL_TECHS_BUSY");
  }

  await releasePreviousBookingSlotsAfterCommit(db, {
    bookingId,
    booking,
    prevDateKey: prevDateKey || dateKey,
    prevIndices,
    newTechIds: assigned.technicianId ? [assigned.technicianId] : [],
    newDateKey: dateKey,
    newReserved: reserved,
  });
  logAssignment({
    stage: "success",
    bookingId,
    technicianId: assigned.technicianId,
  });
  await notifyPartnerAssigned(bookingId, booking, String(assigned.technicianId || ""));
  return assigned;
}

async function authorizeSpecificAssign(
  caller: ApiCaller,
  booking: Record<string, unknown>,
  technicianId: string,
  db: Firestore,
) {
  if (caller.role === "admin" || caller.role === "internal") return;
  if (callerOwnsBooking(caller, booking)) return;
  if (caller.role !== "customer") fail("Not allowed", 403, "FORBIDDEN");
  const current = String(booking.technicianId || "").trim();
  if (current && current === technicianId) return;
  const parentId = String(booking.parentBookingId || booking.originalBookingId || "").trim();
  if (parentId) {
    const parent = await db.doc(`bookings/${parentId}`).get();
    if (parent.exists && String(parent.data()?.technicianId || "") === technicianId) return;
  }
  // Multi-service checkout: later lines may reuse a partner already assigned to this customer.
  if (!current && String(booking.customerId || "") === caller.uid) {
    const other = await db
      .collection("bookings")
      .where("customerId", "==", caller.uid)
      .where("technicianId", "==", technicianId)
      .limit(1)
      .get();
    if (!other.empty) return;
  }
  fail("Not allowed", 403, "FORBIDDEN");
}

async function lockSpecificTechnician(params: {
  db: Firestore;
  bookingId: string;
  booking: Record<string, unknown>;
  technicianId: string;
  dateKey: string;
  slotLabel: string;
  slotIndex: number;
  reserved: number[];
  startMin?: number;
  endMin?: number;
  durationMinutes?: number;
  scheduling?: SchedulingSettings;
  prevDateKey?: string;
  prevIndices?: number[];
}): Promise<AssignPartnerResult> {
  const {
    db,
    bookingId,
    booking,
    technicianId,
    dateKey,
    slotLabel,
    slotIndex,
    reserved,
    startMin,
    endMin,
    durationMinutes,
    scheduling = DEFAULT_SCHEDULING_SETTINGS,
    prevDateKey = dateKey,
    prevIndices = reserved,
  } = params;

  const techRef = db.doc(`technicians/${technicianId}`);
  const bookingRef = db.doc(`bookings/${bookingId}`);
  let technicianName = "";
  const dayIndices = [
    ...new Set([
      ...getWorkingHourSlotIndices(
        Math.min(8, scheduling.workingHours.startHour),
        Math.max(18, scheduling.workingHours.endHour),
      ),
      ...reserved,
    ]),
  ];

  await db.runTransaction(async (tx) => {
    const dayRefs = dayIndices.map((index) =>
      db.doc(`technicians/${technicianId}/busySlots/${buildSlotDocId(dateKey, index)}`),
    );
    const [techSnap, ...daySnaps] = await tx.getAll(techRef, ...dayRefs);
    if (!techSnap.exists) fail("Technician profile missing.", 404, "NOT_FOUND");
    const tech = (techSnap.data() || {}) as Record<string, unknown>;
    if (!isPartnerAssignable(tech)) fail("This technician cannot be assigned.", 409, "NOT_ASSIGNABLE");
    technicianName = String(tech.name ?? "").trim() || "";

    if (startMin != null && endMin != null) {
      const partnerWin = resolveTechnicianWorkingWindowMin(tech, scheduling.workingHours);
      if (startMin < partnerWin.startMin || endMin > partnerWin.endMin) {
        fail("Selected time slot falls outside this technician's working hours.", 409, "OUTSIDE_WORKING_HOURS");
      }
    }

    const rowByIndex = new Map<number, Record<string, unknown> | undefined>();
    const dayRows: Array<Record<string, unknown> | undefined> = [];
    for (let i = 0; i < dayIndices.length; i++) {
      const idx = dayIndices[i]!;
      const snap = daySnaps[i];
      const row = snap.exists ? (snap.data() as Record<string, unknown>) : undefined;
      rowByIndex.set(idx, row);
      dayRows.push(row);
      if (
        doesBusySlotBlockWindow(
          row,
          bookingId,
          startMin,
          endMin,
          scheduling.travelBufferMinutes,
          scheduling.travelBufferMinutes,
        )
      ) {
        fail("ALL_TECHS_BUSY", 409, "ALL_TECHS_BUSY");
      }
    }

    if (
      scheduling.maximumDailyBookings > 0 &&
      countDistinctDailyBookingsFromRows(dayRows, bookingId) >= scheduling.maximumDailyBookings
    ) {
      fail("Technician has reached maximum daily booking capacity.", 409, "DAILY_CAPACITY_REACHED");
    }

    for (const index of reserved) {
      const ref = db.doc(`technicians/${technicianId}/busySlots/${buildSlotDocId(dateKey, index)}`);
      tx.set(
        ref,
        buildBusySlotPayload({
          dateKey,
          slotIndex: index,
          slotLabel: index === slotIndex ? slotLabel : slotLabelFromIndex(index),
          bookingId,
          existingRow: rowByIndex.get(index),
          startMin,
          endMin,
          durationMinutes,
          bufferMinutes: scheduling.travelBufferMinutes,
          createdAt: FieldValue.serverTimestamp(),
        }),
      );
    }
    const phone = technicianPhone(tech);
    tx.update(bookingRef, {
      status: "Assigned",
      technicianId,
      technicianName,
      ...(phone ? { technicianPhone: phone } : {}),
      scheduledSlotDate: dateKey,
      scheduledSlotLabel: slotLabel,
      scheduledSlotIndex: slotIndex,
      reservedSlotIndices: reserved,
      ...(startMin != null ? { scheduledStartMin: startMin } : {}),
      ...(endMin != null ? { scheduledEndMin: endMin } : {}),
      ...(durationMinutes != null ? { durationMinutes } : {}),
      travelBufferMinutes: scheduling.travelBufferMinutes,
      ...partnerAutoAcceptedLifecycleFields(),
      assignmentOfferedAt: FieldValue.serverTimestamp(),
      assignmentRespondedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  await releasePreviousBookingSlotsAfterCommit(db, {
    bookingId,
    booking,
    prevDateKey,
    prevIndices,
    newTechIds: [technicianId],
    newDateKey: dateKey,
    newReserved: reserved,
  });

  const result = {
    success: true as const,
    bookingId,
    technicianId,
    technicianName,
    status: "Assigned",
  };
  await notifyPartnerAssigned(bookingId, booking, technicianId);
  return result;
}
