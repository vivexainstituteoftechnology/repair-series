import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Firestore,
} from "firebase/firestore";
import {
  assignExistingTechnicianAndLockBusySlot,
  isSlotStillAvailable,
} from "@/lib/booking/allocation";
import {
  assignNearestPartnerForBooking,
  assignSpecificPartnerForBooking,
  triggerBackgroundAssignmentQueue,
} from "@/lib/booking/assign-api";
import { buildFullAddress, addressFormToBookingAddress } from "@/lib/booking/address";
import { generateBookingCode } from "@/lib/booking/booking-code";
import { parseDurationMinutes } from "@/lib/booking/duration";
import { resolveBookingSlot, isSlotPast, isPastDateKey } from "@/lib/booking/slots";
import {
  getSlotIndicesForTimeWindow,
  scheduledAtFromMinutesIst,
  slotLabelFromIndex,
} from "@/lib/booking/technician-slots";
import { getServiceCategoryId } from "@/lib/booking/slot-availability";
import type { BookingDraft, ServiceDoc } from "@/lib/booking/types";
import {
  getCustomerProfile,
  incrementCustomerBookings,
  saveCustomerAddresses,
  saveLastUsedAddress,
} from "@/lib/firebase/customer";
import {
  bookingAddressFromForm,
  upsertSavedAddress,
} from "@/lib/booking/saved-addresses";
import { getAuthClient } from "@/lib/firebase/auth";
import {
  calculatePartnerEconomics,
  type CheckoutQuoteLine,
} from "@/lib/pricing";
import {
  lockedBookingPriceFields,
  snapshotFromQuoteLine,
} from "@/lib/pricing/approvalSnapshot";
import { SLOT_NO_LONGER_AVAILABLE } from "@/lib/booking/messages";
import { bookingPaymentFields, type PaymentPreference } from "@/lib/booking/paymentFields";
import { findingPartnerPatch, LIFECYCLE } from "@/lib/booking/lifecycle";
import {
  getServiceImage,
  getServiceName,
  getActiveVariations,
  normalizeVariation,
} from "@/lib/services/helpers";
import {
  canClaimRevisit,
  normalizeRevisitPolicy,
} from "@/lib/booking/revisit";

function scheduledAtFromLocalSlot(
  dateKey: string,
  startHour: number,
  startMinute = 0,
): Date {
  const parts = String(dateKey).trim().split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return new Date(NaN);
  }
  const [y, m, d] = parts;
  return new Date(y, m - 1, d, startHour, startMinute, 0, 0);
}

const BOOKING_STATUS = { NEW: "New", ASSIGNED: "Assigned" } as const;

async function resolveCategoryName(
  db: Firestore,
  categoryId: string,
  fallback?: string,
): Promise<string> {
  const trimmed = String(fallback ?? "").trim();
  if (trimmed) return trimmed;
  const cid = String(categoryId ?? "").trim();
  if (!cid) return "Category";
  try {
    const snap = await getDoc(doc(db, "categories", cid));
    if (snap.exists()) {
      const name = String((snap.data() as { name?: string }).name ?? "").trim();
      if (name) return name;
    }
  } catch {
    /* optional */
  }
  return "Category";
}

export async function createCustomerBooking(
  db: Firestore,
  params: {
    customerId: string;
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    service: ServiceDoc;
    draft: BookingDraft;
    notes?: string;
    revisitFromBookingId?: string;
    promoCode?: string;
    discountAmount?: number;
    /** When set, assign this technician (cart follow-up / shared tech). */
    preferredTechnicianId?: string;
    /** This booking's line from a whole-cart quote (category-wise convenience fee). */
    quoteLine?: CheckoutQuoteLine;
    quantity?: number;
    paymentPreference?: PaymentPreference;
  },
): Promise<{
  bookingId: string;
  bookingCode: string;
  status: string;
  technicianId: string | null;
  serviceName: string;
  scheduledDate: string;
  scheduledTime: string;
  totalAmount: number;
}> {
  const liveUser = getAuthClient()?.currentUser;
  if (!liveUser) {
    throw Object.assign(new Error("Sign in required"), { status: 401 });
  }
  if (params.customerId && params.customerId !== liveUser.uid) {
    throw Object.assign(new Error("Not allowed"), { status: 403 });
  }
  const customerId = liveUser.uid;
  const { customerName, customerPhone, customerEmail, service, draft } = params;
  const revisitFrom = String(params.revisitFromBookingId || "").trim();
  let revisitTechnicianId = String(params.preferredTechnicianId || "").trim();
  let parentServicePolicy: Record<string, unknown> | undefined;
  if (revisitFrom) {
    const parentSnap = await getDoc(doc(db, "bookings", revisitFrom));
    if (!parentSnap.exists()) {
      throw new Error("Original booking not found for revisit.");
    }
    const parent = {
      id: parentSnap.id,
      ...(parentSnap.data() as Record<string, unknown>),
    } as Record<string, unknown> & { id: string };
    if (String(parent.customerId || "") !== customerId) {
      throw new Error("You can only claim revisits on your own bookings.");
    }
    const svcPolicy = (service as { revisitPolicy?: Record<string, unknown> })
      .revisitPolicy;
    parentServicePolicy = svcPolicy;
    if (!canClaimRevisit(parent as Record<string, unknown>, svcPolicy)) {
      throw new Error("No free revisits remaining on this booking.");
    }
    revisitTechnicianId = String(
      parent.technicianId ||
        parent.assignedTechnicianId ||
        parent.techId ||
        "",
    ).trim();
    if (!revisitTechnicianId) {
      throw new Error("Previous technician not found for this booking.");
    }
  }
  const slot = resolveBookingSlot(draft.slotId, draft.slotIndex);
  if (!slot) throw new Error("Invalid time slot selected.");

  const durationMinutes =
    draft.durationMinutes != null && Number(draft.durationMinutes) > 0
      ? Number(draft.durationMinutes)
      : slot.durationMinutes ?? parseDurationMinutes(service.duration, 60);
  const startMin =
    draft.scheduledStartMin != null && Number.isFinite(Number(draft.scheduledStartMin))
      ? Number(draft.scheduledStartMin)
      : slot.startMin ?? slot.startHour * 60 + (slot.startMinute ?? 0);
  const endMin =
    draft.scheduledEndMin != null && Number.isFinite(Number(draft.scheduledEndMin))
      ? Number(draft.scheduledEndMin)
      : slot.endMin ?? startMin + durationMinutes;
  const reservedSlotIndices =
    Array.isArray(draft.reservedSlotIndices) && draft.reservedSlotIndices.length > 0
      ? draft.reservedSlotIndices
      : Array.isArray(slot.touchedSlotIndices) && slot.touchedSlotIndices.length > 0
        ? slot.touchedSlotIndices
        : getSlotIndicesForTimeWindow(startMin, endMin);

  if (isPastDateKey(draft.dateKey)) {
    throw new Error("Cannot book a past date.");
  }
  if (
    isSlotPast(draft.dateKey, {
      ...slot,
      startMin,
      endMin,
      durationMinutes,
    })
  ) {
    throw new Error("This time slot has already passed. Please choose a future slot.");
  }

  const bookingAddress = addressFormToBookingAddress(draft.address);
  const userLat = Number(bookingAddress.lat);
  const userLng = Number(bookingAddress.lng);
  if (!Number.isFinite(userLat) || !Number.isFinite(userLng)) {
    throw new Error(
      "Location coordinates are required. Use current location or confirm your address.",
    );
  }

  const stillFree = await isSlotStillAvailable(db, {
    service,
    userLat,
    userLng,
    dateStr: draft.dateKey,
    slotIndex: slot.slotIndex,
    durationMinutes,
    startMin,
    endMin,
    touchedSlotIndices: reservedSlotIndices,
  });
  if (!stillFree) {
    throw new Error(
      "This slot is no longer available. Please select another slot.",
    );
  }

  const istDate = scheduledAtFromMinutesIst(draft.dateKey, startMin);
  const scheduledAtDate = !Number.isNaN(istDate.getTime())
    ? istDate
    : scheduledAtFromLocalSlot(
        draft.dateKey,
        Math.floor(startMin / 60),
        startMin % 60,
      );
  if (Number.isNaN(scheduledAtDate.getTime())) {
    throw new Error("Invalid booking date.");
  }

  const variationId = draft.variationId?.trim() ?? "";
  let selectedVariations: Array<{
    variationId: string;
    title: string;
    price: number;
    quantity: number;
  }> = [];
  let servicePrice = 0;

  let activeVariations = getActiveVariations(service);
  if ((!activeVariations.length && service.hasVariations) || draft.variationId) {
    try {
      const varSnap = await getDocs(
        query(collection(db, "variations"), where("serviceId", "==", service.id)),
      );
      const extra = varSnap.docs
        .map((d) => normalizeVariation({ id: d.id, ...d.data() } as Record<string, unknown>))
        .filter((v): v is NonNullable<typeof v> => Boolean(v));
      if (extra.length) activeVariations = extra;
    } catch {
      /* keep embedded */
    }
  }
  const categoryId = getServiceCategoryId(service);
  const serviceTypeId = String(service.serviceTypeId || "").trim();
  const serviceCategoryId = String(service.serviceCategoryId || "").trim();
  let priced: CheckoutQuoteLine | null = null;
  let approvalSnapshot = null as ReturnType<typeof snapshotFromQuoteLine> | null;

  if (!revisitFrom) {
    if (!params.quoteLine) {
      throw new Error("Could not confirm the booking amount.");
    }
    priced = params.quoteLine;
    approvalSnapshot = snapshotFromQuoteLine(priced);
    servicePrice = approvalSnapshot.serviceAmount;
    const qty =
      approvalSnapshot.items[0]?.quantity ||
      Math.max(1, Math.round(Number(params.quantity) || 1));
    const unitPrice = approvalSnapshot.items[0]?.unitPrice ?? servicePrice;
    if (service.hasVariations || activeVariations.length > 0) {
      if (!variationId) throw new Error("Select a service option.");
      const match = activeVariations.find((v) => String(v.id) === variationId);
      if (!match) throw new Error("Invalid service option.");
      selectedVariations = [
        {
          variationId: match.id,
          title: match.title,
          price: unitPrice,
          quantity: qty,
        },
      ];
    }
  }

  if (!revisitFrom && (!Number.isFinite(servicePrice) || servicePrice < 0)) {
    throw new Error("Invalid service price.");
  }

  const discountAmount = revisitFrom
    ? 0
    : Math.max(
        0,
        Math.round((Number(priced?.customer.discount ?? params.discountAmount) || 0) * 100) / 100,
      );
  const snapRates = (priced?.snapshot ?? {}) as Record<string, unknown>;
  const promoCode = revisitFrom
    ? ""
    : String(params.promoCode || "").trim().toUpperCase();
  const fullAddress = buildFullAddress(draft.address);
  const categoryName = await resolveCategoryName(
    db,
    categoryId,
    (service as { categoryName?: string }).categoryName,
  );
  const slotLabel =
    String(draft.scheduledSlotLabel ?? "").trim() || slot.label || slotLabelFromIndex(slot.slotIndex);
  const bookingCode = generateBookingCode(8);
  const serviceImg = getServiceImage(service) || "";

  const payload: Record<string, unknown> = {
    customerId,
    customerName: String(customerName).trim(),
    customerPhone: String(customerPhone).trim(),
    phone: String(customerPhone).trim(),
    ...(customerEmail?.trim() ? { customerEmail: customerEmail.trim() } : {}),
    serviceId: service.id,
    serviceName: getServiceName(service),
    ...(serviceImg ? { serviceImage: serviceImg } : {}),
    categoryId,
    categoryName,
    serviceTypeId,
    serviceCategoryId: serviceCategoryId || categoryId,
    variationId: variationId || null,
    variationName: selectedVariations[0]?.title || null,
    serviceVariationId: variationId || "",
    serviceVariationTitle: selectedVariations[0]?.title ?? "",
    address: {
      ...bookingAddress,
      fullAddress,
    },
    scheduledAt: Timestamp.fromDate(scheduledAtDate),
    durationMinutes,
    scheduledStartMin: startMin,
    scheduledEndMin: endMin,
    reservedSlotIndices,
    amount: revisitFrom ? 0 : servicePrice,
    visitingCharge: priced ? Number(priced.customer.visitingCharge) || 0 : 0,
    servicePrice: revisitFrom ? 0 : servicePrice,
    ...(priced && approvalSnapshot
      ? {
            ...lockedBookingPriceFields(approvalSnapshot),
            convenienceFeeRate: Number(priced.convenienceRate) || 0,
            ...calculatePartnerEconomics(
              approvalSnapshot.serviceAmount,
              approvalSnapshot.convenienceFee,
              approvalSnapshot.visitingCharge,
              Number(snapRates.platformFeePercent) || 0,
            ),
            platformFeePercent: Number(snapRates.platformFeePercent) || 0,
            addonFeePercent: Number(snapRates.addonFeePercent) || 0,
            sparePartCommissionPercent: Number(snapRates.sparePartCommissionPercent) || 0,
        }
      : {}),
    scheduledSlotDate: draft.dateKey,
    scheduledSlotLabel: slotLabel,
    scheduledSlotIndex: slot.slotIndex,
    scheduleDateKey: draft.dateKey,
    scheduleSlotIndex: Math.max(0, slot.slotIndex - 1),
    slotStartHour: slot.startHour,
    date: draft.dateKey,
    time: slotLabel,
    slot: slotLabel,
    bookingDate: draft.dateKey,
    ...(promoCode ? { promoCode } : {}),
    ...(discountAmount > 0 ? { discountAmount } : {}),
    notes: params.notes?.trim() ?? (revisitFrom ? "Free revisit claim" : ""),
    addOnServices: [],
    status: BOOKING_STATUS.NEW,
    lifecycleStatus: LIFECYCLE.BOOKING_CREATED,
    ...(service as { serviceTypeId?: string }).serviceTypeId
      ? { serviceTypeId: String((service as { serviceTypeId?: string }).serviceTypeId) }
      : {},
    ...bookingPaymentFields({
      preference: params.paymentPreference || "PAY_LATER",
      amount: priced ? Number(priced.customer.customerTotal) || 0 : 0,
      isRevisit: Boolean(revisitFrom),
    }),
    bookingCode,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...(selectedVariations.length ? { selectedVariations } : {}),
    ...(revisitFrom
      ? {
          isRevisit: true,
          parentBookingId: revisitFrom,
          originalBookingId: revisitFrom,
          revisitReason: "Customer claimed free revisit",
        }
      : (() => {
          const rawPolicy =
            (service as { revisitPolicy?: Record<string, unknown> }).revisitPolicy ||
            null;
          if (!rawPolicy) return {};
          const p = normalizeRevisitPolicy(rawPolicy);
          if (!p.enabled) return {};
          const remaining =
            p.type === "fixed_count"
              ? p.freeRevisitCount
              : p.maxRevisitsInPeriod > 0
                ? p.maxRevisitsInPeriod
                : p.freeRevisitCount || 1;
          return {
            revisitPolicy: p,
            revisitRemaining: remaining,
            remainingRevisits: remaining,
            freeRevisitsRemaining: remaining,
            revisitHistory: [],
          };
        })()),
  };

  const ref = await addDoc(collection(db, "bookings"), payload);
  const bookingId = ref.id;

  // 1. Immediately persist assignment task into database-backed queue
  try {
    await setDoc(doc(db, "partnerAssignmentQueue", bookingId), {
      bookingId,
      status: "pending",
      attempts: 0,
      maxAttempts: 5,
      dateStr: draft.dateKey,
      slotIndex: slot.slotIndex,
      slotLabel,
      reservedSlotIndices,
      startMin,
      endMin,
      durationMinutes,
      categoryId,
      serviceTypeId: serviceTypeId || null,
      serviceCategoryId: serviceCategoryId || categoryId,
      userLat,
      userLng,
      preferredTechnicianId: revisitTechnicianId || params.preferredTechnicianId || null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    /* queue table write failure falls back to on-demand synthesis in process-queue */
  }

  // 2. Atomic server slot validation & transactional partner lock before confirming
  let assignedTechId: string | null = null;
  let finalStatus: string = BOOKING_STATUS.NEW;
  try {
    const preferred = revisitTechnicianId || String(params.preferredTechnicianId || "").trim();
    const assignResult = preferred
      ? await assignSpecificPartnerForBooking({
          bookingId,
          technicianId: preferred,
          dateStr: draft.dateKey,
          slotIndex: slot.slotIndex,
          slotLabel,
          reservedSlotIndices,
          startMin,
          endMin,
          durationMinutes,
          categoryId,
          serviceTypeId: serviceTypeId || undefined,
          serviceCategoryId: serviceCategoryId || undefined,
        })
      : await assignNearestPartnerForBooking({
          bookingId,
          dateStr: draft.dateKey,
          slotIndex: slot.slotIndex,
          slotLabel,
          reservedSlotIndices,
          startMin,
          endMin,
          durationMinutes,
          categoryId,
          serviceTypeId: serviceTypeId || undefined,
          serviceCategoryId: serviceCategoryId || undefined,
          userLat,
          userLng,
        });
    assignedTechId = assignResult.technicianId ?? null;
    finalStatus = assignResult.status || BOOKING_STATUS.ASSIGNED;
  } catch (assignErr) {
    const code = String((assignErr as { code?: string })?.code || "");
    if (
      code === "ALL_TECHS_BUSY" ||
      code === "PAST_SLOT" ||
      code === "NO_ELIGIBLE_PARTNER" ||
      code === "OUTSIDE_WORKING_HOURS" ||
      code === "DAILY_CAPACITY_REACHED"
    ) {
      await Promise.all([
        deleteDoc(ref).catch(() => undefined),
        deleteDoc(doc(db, "partnerAssignmentQueue", bookingId)).catch(() => undefined),
      ]);
      throw new Error(
        code === "PAST_SLOT"
          ? "This time slot has already passed. Please select a future slot."
          : code === "OUTSIDE_WORKING_HOURS"
            ? "Selected slot falls outside service working hours. Please pick another slot."
            : "This time slot is no longer available. Please choose another available slot.",
      );
    }
    // Transient server/network error: keep booking + persistent queue worker
    triggerBackgroundAssignmentQueue(bookingId);
  }

  // 3. Handle revisit parent link if applicable
  if (revisitFrom && revisitTechnicianId) {
    try {
      const parentRef = doc(db, "bookings", revisitFrom);
      const parentSnap = await getDoc(parentRef);
      if (parentSnap.exists()) {
        const p = parentSnap.data() || {};
        const history = Array.isArray(p.revisitHistory) ? [...p.revisitHistory] : [];
        history.push({
          bookingId,
          bookingCode,
          claimedAt: new Date().toISOString(),
          technicianId: revisitTechnicianId,
        });
        const remainingRaw =
          p.revisitRemaining ?? p.remainingRevisits ?? p.freeRevisitsRemaining;
        const patch: Record<string, unknown> = {
          revisitHistory: history,
          updatedAt: serverTimestamp(),
        };
        if (remainingRaw != null && Number.isFinite(Number(remainingRaw))) {
          const next = Math.max(0, Math.round(Number(remainingRaw)) - 1);
          patch.revisitRemaining = next;
          patch.remainingRevisits = next;
          patch.freeRevisitsRemaining = next;
        }
        await updateDoc(parentRef, patch);
      }
    } catch {
      /* best effort */
    }
  }

  // 4. Update customer address cache and profile booking counter
  try {
    await incrementCustomerBookings(db, customerId);
  } catch {
    /* profile counter must not fail a committed booking */
  }
  const savedAddress = {
    ...bookingAddressFromForm(draft.address),
    ...bookingAddress,
    fullAddress,
  };
  try {
    await saveLastUsedAddress(db, customerId, savedAddress);
  } catch {
    /* address cache must not fail a committed booking */
  }
  try {
    const profile = await getCustomerProfile(db, customerId);
    const nextAddresses = upsertSavedAddress(profile?.addresses, savedAddress);
    await saveCustomerAddresses(db, customerId, nextAddresses);
  } catch {
    /* best effort */
  }

  // 5. Fire initial created notification asynchronously
  try {
    const { requestRemotePush } = await import("@/lib/notify/remote-notify");
    void requestRemotePush({
      eventType: "created",
      bookingId,
      customerId,
      technicianId: "",
      serviceName: getServiceName(service),
      bookingCode,
      audience: "customer",
    }).catch(() => {});
  } catch {
    /* optional */
  }

  // 6. Return INSTANT booking success
  return {
    bookingId,
    bookingCode,
    status: finalStatus,
    technicianId: assignedTechId,
    serviceName: getServiceName(service),
    scheduledDate: draft.dateKey,
    scheduledTime: slotLabel,
    totalAmount: priced ? Number(priced.customer.customerTotal) || 0 : servicePrice,
  };
}
