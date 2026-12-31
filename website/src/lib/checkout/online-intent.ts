import { FieldValue, Timestamp, type Firestore } from "firebase-admin/firestore";
import {
  calculateCartPricing,
  calculateTransactionFinance,
  resolveFinancialSettings,
} from "@/lib/server/finance";
import { resolveCatalogServicePriceFromData } from "@/lib/server/finance/catalogPrice";
import { evaluateCouponData } from "@/lib/server/finance/loadCoupon";
import { calculatePartnerEconomics, type CheckoutQuoteLine } from "@/lib/pricing";
import { lockedBookingPriceFields, snapshotFromQuoteLine } from "@/lib/pricing/approvalSnapshot";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { generateBookingCode } from "@/lib/booking/booking-code";
import {
  addressFormToBookingAddress,
  buildFullAddress,
  type AddressForm,
} from "@/lib/booking/address";
import { parseDurationMinutes } from "@/lib/booking/duration";
import { isPastDateKey, isSlotPast, resolveBookingSlot } from "@/lib/booking/slots";
import {
  getSlotIndicesForTimeWindow,
  scheduledAtFromMinutesIst,
  slotLabelFromIndex,
} from "@/lib/booking/technician-slots";
import { normalizeRevisitPolicy } from "@/lib/booking/revisit";
import { bookingAddressFromForm, upsertSavedAddress } from "@/lib/booking/saved-addresses";
import {
  computeDurationSlotsAvailability,
  techMatchesCategory,
  type BusySlotEntry,
  type RequiredCategoryGroup,
} from "@/lib/booking/slot-allocation";
import { normalizeSchedulingSettings } from "@/lib/booking/scheduling";
import {
  getActiveVariations,
  getServiceImage,
  getServiceName,
  normalizeVariation,
} from "@/lib/services/helpers";
import type { BookingDraft, ServiceDoc, TechnicianDoc } from "@/lib/booking/types";
import { assignPartner } from "@/lib/server/assignment/assignPartner";
import { sendBookingNotification } from "@/lib/notifications/send";
import { notifyAdmins } from "@/lib/notifications/admin-notify";
import { normalizeRazorpayContact } from "@/lib/payments/prefill";
import { throwComingSoonError } from "@/lib/server/comingSoonGuard";
import { isEntityComingSoon } from "@/lib/catalog/coming-soon";

export const CHECKOUT_INTENT_TTL_MS = 30 * 60 * 1000;

export type CheckoutIntentCartItemInput = {
  lineId?: string;
  serviceId?: string;
  variationId?: string;
  quantity?: number;
};

export type PreparedIntentBookingLine = {
  bookingId: string;
  bookingCode: string;
  serviceName: string;
  categoryId: string;
  serviceTypeId: string;
  serviceCategoryId: string;
  totalAmount: number;
  amountPaise: number;
  sharedTechnicianGroupKey: string;
  queueMeta: {
    dateStr: string;
    slotIndex: number;
    slotLabel: string;
    reservedSlotIndices: number[];
    startMin: number;
    endMin: number;
    durationMinutes: number;
    categoryId: string;
    serviceTypeId: string | null;
    serviceCategoryId: string;
    userLat: number;
    userLng: number;
  };
  bookingData: Record<string, unknown>;
};

export type BuiltOnlineCheckoutIntent = {
  intentId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  amountPaise: number;
  totalAmount: number;
  summaryName: string;
  scheduledDate: string;
  scheduledTime: string;
  savedAddress: Record<string, unknown>;
  promoCode: string;
  lines: PreparedIntentBookingLine[];
};

export type ConfirmCheckoutIntentResult = {
  ok: true;
  alreadyCompleted: boolean;
  applied: boolean;
  intentId: string;
  bookingId: string;
  bookingIds: string[];
  bookingCode: string;
  bookingCodes: string[];
  serviceName: string;
  scheduledDate: string;
  scheduledTime: string;
  totalAmount: number;
};

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefined(v)) as unknown as T;
  }
  if (value && typeof value === "object" && !(value instanceof Timestamp)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = stripUndefined(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Validates cart items, slot availability, coupon, and authoritative v3 pricing
 * for a Payment-First online checkout intent WITHOUT creating live bookings,
 * locking busySlots, queueing partner assignment, or firing notifications.
 */
export async function buildOnlineCheckoutIntentData(
  db: Firestore,
  params: {
    intentId: string;
    customerId: string;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    items: CheckoutIntentCartItemInput[];
    draft: Pick<
      BookingDraft,
      | "address"
      | "dateKey"
      | "slotId"
      | "slotIndex"
      | "scheduledSlotLabel"
      | "scheduledStartMin"
      | "scheduledEndMin"
      | "durationMinutes"
      | "reservedSlotIndices"
    >;
    promoCode?: string;
    notes?: string;
  },
): Promise<BuiltOnlineCheckoutIntent> {
  const { intentId, customerId, draft } = params;
  const rawItems = params.items.slice(0, 30).filter((it) => String(it?.serviceId || "").trim());
  if (rawItems.length === 0) {
    throw Object.assign(new Error("Your cart is empty."), { status: 400 });
  }
  if (!draft?.dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(draft.dateKey)) {
    throw Object.assign(new Error("Select a valid service date."), { status: 400 });
  }
  const slot = resolveBookingSlot(draft.slotId, draft.slotIndex);
  if (!slot) {
    throw Object.assign(new Error("Invalid time slot selected."), { status: 400 });
  }
  if (isPastDateKey(draft.dateKey)) {
    throw Object.assign(new Error("Cannot book a past date."), { status: 400 });
  }

  const bookingAddress = addressFormToBookingAddress(draft.address as AddressForm);
  const userLat = Number(bookingAddress.lat);
  const userLng = Number(bookingAddress.lng);
  if (!Number.isFinite(userLat) || !Number.isFinite(userLng)) {
    throw Object.assign(
      new Error("Location coordinates are required. Use current location or confirm your address."),
      { status: 400 },
    );
  }
  const fullAddress = buildFullAddress(draft.address as AddressForm);

  const uniqueServiceIds = [...new Set(rawItems.map((i) => String(i.serviceId || "").trim()))];
  const promoCode = String(params.promoCode || "").trim().toUpperCase();

  // Batched parallel reads (zero N+1 queries)
  const [genSnap, invSnap, schedSnap, custSnap, svcSnaps, varSnaps, techSnap, couponSnapPair] =
    await Promise.all([
      db.doc("settings/general").get(),
      db.doc("settings/invoice").get(),
      db.doc("settings/scheduling").get(),
      db.doc(`customers/${customerId}`).get(),
      db.getAll(...uniqueServiceIds.map((id) => db.doc(`services/${id}`))),
      Promise.all(
        uniqueServiceIds.map((id) => db.collection("variations").where("serviceId", "==", id).get()),
      ),
      db.collection("technicians").get(),
      promoCode
        ? Promise.all([
            db.collection("coupons").where("code", "==", promoCode).limit(1).get(),
            db.collection("offers").where("code", "==", promoCode).limit(1).get(),
          ])
        : Promise.resolve(null),
    ]);

  const customerData = (custSnap.data() || {}) as Record<string, unknown>;
  const customerName = String(params.customerName || customerData.name || customerData.displayName || "Customer").trim();
  const rawPhone =
    params.customerPhone ||
    customerData.phone ||
    customerData.phoneNumber ||
    customerData.mobile ||
    "";
  const customerPhone = normalizeRazorpayContact(rawPhone) || String(rawPhone).trim();
  const customerEmail = String(params.customerEmail || customerData.email || "").trim();
  if (!customerPhone) {
    throw Object.assign(new Error("Add a phone number in your profile before booking."), {
      status: 400,
    });
  }

  const serviceById = new Map<string, { raw: Record<string, unknown>; doc: ServiceDoc; vars: ReturnType<typeof getActiveVariations> }>();
  for (let i = 0; i < uniqueServiceIds.length; i += 1) {
    const id = uniqueServiceIds[i]!;
    const snap = svcSnaps[i]!;
    if (!snap.exists) {
      throw Object.assign(new Error(`Service not found: ${id}`), { status: 404 });
    }
    const raw = (snap.data() || {}) as Record<string, unknown>;
    const docData = { id: snap.id, ...raw } as ServiceDoc;
    let activeVariations = getActiveVariations(docData);
    const vSnap = varSnaps[i]!;
    if (!vSnap.empty) {
      const extra = vSnap.docs
        .map((d) => normalizeVariation({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .filter((v): v is NonNullable<typeof v> => Boolean(v));
      if (extra.length) activeVariations = extra;
    }
    serviceById.set(id, {
      raw: {
        ...raw,
        ...(activeVariations.length > 0 ? { variations: activeVariations } : {}),
      },
      doc: docData,
      vars: activeVariations,
    });
  }

  const categoryIds = [
    ...new Set(
      [...serviceById.values()]
        .map((s) => String(s.doc.categoryId ?? s.doc.category_id ?? "").trim())
        .filter(Boolean),
    ),
  ];
  const catSnaps =
    categoryIds.length > 0
      ? await db.getAll(...categoryIds.map((cid) => db.doc(`categories/${cid}`)))
      : [];
  const catNameById = new Map<string, string>();
  const serviceTypeIds = new Set<string>();
  for (let i = 0; i < categoryIds.length; i += 1) {
    const c = catSnaps[i];
    if (c?.exists) {
      const catData = (c.data() || {}) as Record<string, unknown>;
      if (isEntityComingSoon(catData)) {
        throwComingSoonError();
      }
      const stId = String(catData.serviceTypeId ?? catData.service_type_id ?? "").trim();
      if (stId) serviceTypeIds.add(stId);
      catNameById.set(categoryIds[i]!, String(catData.name || "Category").trim());
    }
  }
  for (const entry of serviceById.values()) {
    if (isEntityComingSoon(entry.raw)) {
      throwComingSoonError();
    }
    const stId = String(entry.raw.serviceTypeId ?? entry.raw.service_type_id ?? "").trim();
    if (stId) serviceTypeIds.add(stId);
  }
  if (serviceTypeIds.size > 0) {
    const stSnaps = await db.getAll(
      ...[...serviceTypeIds].map((id) => db.doc(`serviceTypes/${id}`)),
    );
    for (const stSnap of stSnaps) {
      if (stSnap?.exists && isEntityComingSoon((stSnap.data() || {}) as Record<string, unknown>)) {
        throwComingSoonError();
      }
    }
  }

  const firstService = serviceById.get(String(rawItems[0]!.serviceId || "").trim())!.doc;
  const durationMinutes =
    draft.durationMinutes != null && Number(draft.durationMinutes) > 0
      ? Math.min(600, Math.round(Number(draft.durationMinutes)))
      : slot.durationMinutes ?? parseDurationMinutes(firstService.duration, 60);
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
      ? draft.reservedSlotIndices.map(Number).filter((n) => Number.isFinite(n) && n >= 1)
      : Array.isArray(slot.touchedSlotIndices) && slot.touchedSlotIndices.length > 0
        ? slot.touchedSlotIndices
        : getSlotIndicesForTimeWindow(startMin, endMin);

  if (
    isSlotPast(draft.dateKey, {
      ...slot,
      startMin,
      endMin,
      durationMinutes,
    })
  ) {
    throw Object.assign(
      new Error("This time slot has already passed. Please choose a future slot."),
      { status: 400, code: "PAST_SLOT" },
    );
  }

  const scheduledAtDate = scheduledAtFromMinutesIst(draft.dateKey, startMin);
  if (Number.isNaN(scheduledAtDate.getTime())) {
    throw Object.assign(new Error("Invalid booking date."), { status: 400 });
  }
  const slotLabel =
    String(draft.scheduledSlotLabel ?? "").trim() || slot.label || slotLabelFromIndex(slot.slotIndex);

  // Authoritative read-only slot availability check (NO busySlots locked yet!)
  const requiredGroupsMap = new Map<string, RequiredCategoryGroup>();
  for (const item of rawItems) {
    const sid = String(item.serviceId || "").trim();
    const svc = serviceById.get(sid)!.doc;
    const cid = String(svc.categoryId ?? svc.category_id ?? "").trim();
    const stid = String(svc.serviceTypeId || "").trim();
    const scid = String(svc.serviceCategoryId || cid).trim();
    if (!cid) continue;
    const key = `${cid}|${stid}|${scid}`;
    if (!requiredGroupsMap.has(key)) {
      requiredGroupsMap.set(key, {
        categoryId: cid,
        serviceTypeId: stid || undefined,
        serviceCategoryId: scid || undefined,
      });
    }
  }
  const requiredGroups = [...requiredGroupsMap.values()];
  const allTechnicians = techSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as object),
  })) as TechnicianDoc[];
  const targetCatIds = [...new Set(requiredGroups.map((g) => g.categoryId).filter(Boolean))];
  const categoryTechs = allTechnicians.filter((t) =>
    targetCatIds.some((cid) => techMatchesCategory(t as unknown as Record<string, unknown>, cid)),
  );
  const busyByTech: Record<string, BusySlotEntry[]> = {};
  if (categoryTechs.length > 0) {
    const busySnaps = await Promise.all(
      categoryTechs.map((t) =>
        db.collection(`technicians/${t.id}/busySlots`).where("date", "==", draft.dateKey).get(),
      ),
    );
    for (let i = 0; i < categoryTechs.length; i += 1) {
      busyByTech[categoryTechs[i]!.id] = busySnaps[i]!.docs.map((d) => ({
        id: d.id,
        ...(d.data() as object),
      }));
    }
  }
  const scheduling = normalizeSchedulingSettings(
    schedSnap.exists ? (schedSnap.data() as Record<string, unknown>) : undefined,
  );
  const slotAvail = computeDurationSlotsAvailability({
    categoryId: targetCatIds[0] || "",
    requiredGroups,
    durationMinutes,
    userLat,
    userLng,
    dateKey: draft.dateKey,
    radiusKm: 0,
    allTechnicians,
    busyByTech,
    scheduling,
  });
  const matchingSlot = slotAvail.slots.find(
    (s) => s.id === slot.id || (s.startMin != null && Math.abs(s.startMin - startMin) < 1),
  );
  if (!matchingSlot) {
    throw Object.assign(
      new Error("This time slot is no longer available. Please choose another available slot."),
      { status: 409, code: "ALL_TECHS_BUSY" },
    );
  }

  // Authoritative v3 cart pricing
  const settings = resolveFinancialSettings(
    (genSnap.data() || {}) as Record<string, unknown>,
    (invSnap.data() || {}) as Record<string, unknown>,
    { financeFormulaVersion: "v3" },
  );

  const pricedInputs = rawItems.map((line, idx) => {
    const sid = String(line.serviceId || "").trim();
    const entry = serviceById.get(sid)!;
    const variationId = String(line.variationId || "").trim();
    if ((entry.doc.hasVariations || entry.vars.length > 0) && !variationId) {
      throw Object.assign(new Error(`Select a service option for ${getServiceName(entry.doc)}.`), {
        status: 400,
      });
    }
    if (variationId && entry.vars.length > 0) {
      const match = entry.vars.find((v) => String(v.id) === variationId);
      if (!match) {
        throw Object.assign(new Error(`Invalid service option for ${getServiceName(entry.doc)}.`), {
          status: 400,
        });
      }
    }
    const catPrice = resolveCatalogServicePriceFromData(sid, entry.raw, {
      variationId,
      quantity: line.quantity,
    });
    return {
      lineId: String(line.lineId || `line_${idx}`),
      categoryId: String(entry.doc.categoryId ?? entry.doc.category_id ?? "").trim(),
      unitPrice: catPrice.unitPrice,
      quantity: catPrice.quantity,
      serviceId: sid,
      variationId,
    };
  });

  const cart = calculateCartPricing(
    pricedInputs.map((l) => ({
      lineId: l.lineId,
      categoryId: l.categoryId,
      unitPrice: l.unitPrice,
      quantity: l.quantity,
    })),
  );

  // Coupon applies to the first line (matches existing cart-checkout.tsx & bookings/create behavior)
  let couponEval = null;
  if (promoCode && couponSnapPair) {
    const [couponQ, offerQ] = couponSnapPair;
    const couponDoc = !couponQ.empty
      ? (couponQ.docs[0].data() as Record<string, unknown>)
      : !offerQ.empty
        ? (offerQ.docs[0].data() as Record<string, unknown>)
        : null;
    const firstCartLine = cart.lines[0]!;
    const evalRes = evaluateCouponData(
      promoCode,
      couponDoc,
      firstCartLine.serviceAmount + firstCartLine.convenienceFee,
    );
    if (!evalRes.valid) {
      throw Object.assign(new Error(evalRes.message || "Invalid coupon code."), { status: 400 });
    }
    couponEval = evalRes;
  }

  const preparedLines: PreparedIntentBookingLine[] = [];
  let totalPaise = 0;

  for (let idx = 0; idx < pricedInputs.length; idx += 1) {
    const meta = pricedInputs[idx]!;
    const cartLine = cart.lines[idx]!;
    const svcEntry = serviceById.get(meta.serviceId)!;
    const service = svcEntry.doc;
    const snap = calculateTransactionFinance({
      formulaVersion: "v3",
      serviceAmount: cartLine.serviceAmount,
      customerConvenienceFee: cartLine.convenienceFee,
      visitingCharge: cartLine.visitingCharge,
      addedServicesAmount: 0,
      sparePartsAmount: 0,
      coupon: idx === 0 ? couponEval : null,
      platformFeePercent: settings.serviceCommissionPercent,
      addonFeePercent: settings.additionalServiceCommissionPercent,
      sparePartCommissionPercent: settings.sparePartCommissionPercent,
      gstPercent: 0,
      spareParts: [],
    });

    const quoteLine: CheckoutQuoteLine = {
      lineId: meta.lineId,
      serviceId: meta.serviceId,
      variationId: meta.variationId,
      categoryId: cartLine.categoryId,
      quantity: cartLine.quantity,
      convenienceRate: cartLine.convenienceRate,
      customer: {
        serviceAmount: snap.serviceAmount,
        serviceSubtotal: snap.serviceAmount,
        customerConvenienceFee: snap.convenienceFee,
        platformFee: snap.convenienceFee,
        visitingCharge: snap.visitingCharge,
        discount: snap.discount,
        gstAmount: 0,
        taxAmount: 0,
        totalTax: 0,
        customerTotal: snap.finalAmount,
        finalPayable: snap.finalAmount,
      },
      snapshot: snap,
    };
    const approvalSnapshot = snapshotFromQuoteLine(quoteLine);
    const lineTotal = Math.max(0, Math.round(snap.finalAmount * 100) / 100);
    const linePaise = Math.round(lineTotal * 100);
    totalPaise += linePaise;

    const categoryId = String(service.categoryId ?? service.category_id ?? "").trim();
    const serviceTypeId = String(service.serviceTypeId || "").trim();
    const serviceCategoryId = String(service.serviceCategoryId || categoryId).trim();
    const categoryName =
      catNameById.get(categoryId) ||
      String((service as { categoryName?: string }).categoryName || "Category").trim();
    const serviceImg = getServiceImage(service) || "";
    const discountAmount = Math.max(0, Math.round(snap.discount * 100) / 100);
    const matchVar = meta.variationId
      ? svcEntry.vars.find((v) => String(v.id) === meta.variationId)
      : undefined;
    const selectedVariations = matchVar
      ? [
          {
            variationId: matchVar.id,
            title: matchVar.title,
            price: approvalSnapshot.items[0]?.unitPrice ?? meta.unitPrice,
            quantity: approvalSnapshot.items[0]?.quantity || meta.quantity,
          },
        ]
      : [];

    const bookingRef = db.collection("bookings").doc();
    const bookingCode = generateBookingCode(8);

    const rawPolicy = (service as { revisitPolicy?: Record<string, unknown> }).revisitPolicy || null;
    const revisitFields = (() => {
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
    })();

    const bookingData = stripUndefined<Record<string, unknown>>({
      customerId,
      customerName,
      customerPhone,
      phone: customerPhone,
      ...(customerEmail ? { customerEmail } : {}),
      serviceId: service.id,
      serviceName: getServiceName(service),
      ...(serviceImg ? { serviceImage: serviceImg } : {}),
      categoryId,
      categoryName,
      serviceTypeId,
      serviceCategoryId,
      variationId: meta.variationId || null,
      variationName: selectedVariations[0]?.title || null,
      serviceVariationId: meta.variationId || "",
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
      ...lockedBookingPriceFields(approvalSnapshot),
      convenienceFeeRate: Number(quoteLine.convenienceRate) || 0,
      ...calculatePartnerEconomics(
        approvalSnapshot.serviceAmount,
        approvalSnapshot.convenienceFee,
        approvalSnapshot.visitingCharge,
        Number(snap.platformFeePercent) || 0,
      ),
      platformFeePercent: Number(snap.platformFeePercent) || 0,
      addonFeePercent: Number(snap.addonFeePercent) || 0,
      sparePartCommissionPercent: Number(snap.sparePartCommissionPercent) || 0,
      scheduledSlotDate: draft.dateKey,
      scheduledSlotLabel: slotLabel,
      scheduledSlotIndex: slot.slotIndex,
      scheduleDateKey: draft.dateKey,
      scheduleSlotIndex: slot.slotIndex,
      slotStartHour: slot.startHour,
      date: draft.dateKey,
      time: slotLabel,
      slot: slotLabel,
      bookingDate: draft.dateKey,
      ...(idx === 0 && promoCode ? { promoCode } : {}),
      ...(discountAmount > 0 ? { discountAmount } : {}),
      notes: String(params.notes || "").trim(),
      addOnServices: [],
      status: "New",
      lifecycleStatus: LIFECYCLE.BOOKING_CREATED,
      bookingCode,
      checkoutIntentId: intentId,
      ...(selectedVariations.length ? { selectedVariations } : {}),
      ...revisitFields,
    });

    preparedLines.push({
      bookingId: bookingRef.id,
      bookingCode,
      serviceName: getServiceName(service),
      categoryId,
      serviceTypeId,
      serviceCategoryId,
      totalAmount: lineTotal,
      amountPaise: linePaise,
      sharedTechnicianGroupKey: `${categoryId}|${serviceTypeId}|${serviceCategoryId}`,
      queueMeta: {
        dateStr: draft.dateKey,
        slotIndex: slot.slotIndex,
        slotLabel,
        reservedSlotIndices,
        startMin,
        endMin,
        durationMinutes,
        categoryId,
        serviceTypeId: serviceTypeId || null,
        serviceCategoryId,
        userLat,
        userLng,
      },
      bookingData,
    });
  }

  if (totalPaise < 100) {
    throw Object.assign(new Error("Payable amount must be at least ₹1 for online payment."), {
      status: 400,
    });
  }

  const firstLine = preparedLines[0]!;
  const summaryName =
    preparedLines.length > 1
      ? `${firstLine.serviceName} + ${preparedLines.length - 1} more`
      : firstLine.serviceName;

  const savedAddress = stripUndefined({
    ...bookingAddressFromForm(draft.address as AddressForm),
    ...bookingAddress,
    fullAddress,
  });

  return {
    intentId,
    customerId,
    customerName,
    customerPhone,
    customerEmail,
    amountPaise: totalPaise,
    totalAmount: Math.round(totalPaise) / 100,
    summaryName,
    scheduledDate: draft.dateKey,
    scheduledTime: slotLabel,
    savedAddress,
    promoCode: couponEval ? promoCode : "",
    lines: preparedLines,
  };
}

/**
 * Atomically converts a verified paid checkoutIntent into real confirmed booking(s).
 * - Guarded by checkoutIntents/{intentId}.status === "COMPLETED" AND paymentEvents/rzp:{paymentId}.
 * - Safe against concurrent verify + webhook delivery (creates bookings exactly once).
 * - Enqueues partnerAssignmentQueue, attempts partner assignment, updates customer counters,
 *   and dispatches customer + admin notifications ONLY after verified payment commit.
 */
export async function confirmCheckoutIntent(
  db: Firestore,
  params: {
    intentId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    amountPaise: number;
    source: "verify" | "webhook";
  },
): Promise<ConfirmCheckoutIntentResult> {
  const { intentId, razorpayOrderId, razorpayPaymentId, amountPaise, source } = params;
  const intentRef = db.doc(`checkoutIntents/${intentId}`);
  const eventKey = `rzp:${razorpayPaymentId}`;
  const eventRef = db.doc(`paymentEvents/${eventKey}`);

  let alreadyCompleted = false;
  let intentData: Record<string, unknown> | null = null;
  let bookingIds: string[] = [];
  let bookingCodes: string[] = [];
  let lines: PreparedIntentBookingLine[] = [];

  await db.runTransaction(async (tx) => {
    const [intentSnap, eventSnap] = await Promise.all([tx.get(intentRef), tx.get(eventRef)]);
    if (!intentSnap.exists) {
      throw Object.assign(new Error("Checkout session not found."), { status: 404 });
    }
    intentData = (intentSnap.data() || {}) as Record<string, unknown>;
    const storedOrderId = String(intentData.razorpayOrderId || "").trim();
    const expectedPaise = Math.round(Number(intentData.amountPaise) || 0);

    if (!storedOrderId || storedOrderId !== razorpayOrderId) {
      throw Object.assign(new Error("Razorpay order ID mismatch."), {
        status: 400,
        code: "ORDER_MISMATCH",
      });
    }

    if (String(intentData.status || "") === "COMPLETED") {
      alreadyCompleted = true;
      bookingIds = Array.isArray(intentData.bookingIds)
        ? intentData.bookingIds.map(String)
        : [];
      bookingCodes = Array.isArray(intentData.bookingCodes)
        ? intentData.bookingCodes.map(String)
        : [];
      return;
    }

    if (eventSnap.exists) {
      const ev = (eventSnap.data() || {}) as Record<string, unknown>;
      if (String(ev.intentId || "") === intentId) {
        alreadyCompleted = true;
        bookingIds = Array.isArray(ev.bookingIds) ? ev.bookingIds.map(String) : [];
        bookingCodes = Array.isArray(intentData.bookingCodes)
          ? intentData.bookingCodes.map(String)
          : [];
        return;
      }
      throw Object.assign(new Error("Payment ID already applied to another transaction."), {
        status: 409,
        code: "PAYMENT_ALREADY_USED",
      });
    }

    if (expectedPaise > 0 && Math.abs(amountPaise - expectedPaise) > 1) {
      throw Object.assign(new Error("Payment amount mismatch."), {
        status: 409,
        code: "AMOUNT_MISMATCH",
      });
    }

    lines = Array.isArray(intentData.lines)
      ? (intentData.lines as PreparedIntentBookingLine[])
      : [];
    if (lines.length === 0) {
      throw Object.assign(new Error("Checkout session has no service lines."), { status: 500 });
    }

    const isMulti = lines.length > 1;
    bookingIds = lines.map((l) => l.bookingId);
    bookingCodes = lines.map((l) => l.bookingCode);

    for (const line of lines) {
      const bookingRef = db.doc(`bookings/${line.bookingId}`);
      const paymentObj: Record<string, unknown> = {
        method: "ONLINE",
        status: "PAID",
        amount: line.totalAmount,
        paidAt: FieldValue.serverTimestamp(),
        verifiedAt: FieldValue.serverTimestamp(),
        razorpayOrderId,
        razorpayPaymentId,
        ...(isMulti
          ? { isMultiBookingPayment: true, sharedPaymentTotalPaise: expectedPaise }
          : {}),
      };
      tx.set(bookingRef, {
        ...line.bookingData,
        payment: paymentObj,
        paymentStatus: "paid",
        paidAmount: line.totalAmount,
        paymentRequired: false,
        razorpayOrderId,
        razorpayPaymentId,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.set(db.doc(`partnerAssignmentQueue/${line.bookingId}`), {
        bookingId: line.bookingId,
        status: "pending",
        attempts: 0,
        maxAttempts: 5,
        dateStr: line.queueMeta.dateStr,
        slotIndex: line.queueMeta.slotIndex,
        slotLabel: line.queueMeta.slotLabel,
        reservedSlotIndices: line.queueMeta.reservedSlotIndices,
        startMin: line.queueMeta.startMin,
        endMin: line.queueMeta.endMin,
        durationMinutes: line.queueMeta.durationMinutes,
        categoryId: line.queueMeta.categoryId,
        serviceTypeId: line.queueMeta.serviceTypeId,
        serviceCategoryId: line.queueMeta.serviceCategoryId,
        userLat: line.queueMeta.userLat,
        userLng: line.queueMeta.userLng,
        preferredTechnicianId: null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    tx.set(eventRef, {
      type: "checkout_intent",
      intentId,
      bookingIds,
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      amountPaise,
      source,
      processedAt: FieldValue.serverTimestamp(),
    });

    tx.update(intentRef, {
      status: "COMPLETED",
      bookingIds,
      bookingCodes,
      razorpayPaymentId,
      completedBy: source,
      completedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  const data = (intentData ?? {}) as Record<string, unknown>;
  const customerId = String(data.customerId || "");
  const summaryName = String(data.summaryName || lines[0]?.serviceName || "Service");
  const scheduledDate = String(data.scheduledDate || "");
  const scheduledTime = String(data.scheduledTime || "");
  const totalAmount = Math.round(Number(data.amountPaise || amountPaise)) / 100;

  // Post-commit side effects run ONLY once (the winning transaction commits)
  if (!alreadyCompleted && lines.length > 0) {
    const preferredIds = Array.isArray(data.preferredTechnicianIds)
      ? data.preferredTechnicianIds.map((id) => String(id || "").trim()).filter(Boolean)
      : [];
    const techByGroup = new Map<string, string>();
    for (const line of lines) {
      const preferred = techByGroup.get(line.sharedTechnicianGroupKey) || "";
      try {
        const assignRes = await assignPartner({
          bookingId: line.bookingId,
          mode: preferred ? "specific" : "nearest",
          caller: { uid: "internal", role: "internal" },
          technicianId: preferred || undefined,
          preferredTechnicianIds: !preferred && preferredIds.length ? preferredIds : undefined,
          dateStr: line.queueMeta.dateStr,
          slotIndex: line.queueMeta.slotIndex,
          slotLabel: line.queueMeta.slotLabel,
          reservedSlotIndices: line.queueMeta.reservedSlotIndices,
          startMin: line.queueMeta.startMin,
          endMin: line.queueMeta.endMin,
          durationMinutes: line.queueMeta.durationMinutes,
          categoryId: line.queueMeta.categoryId,
          serviceTypeId: line.queueMeta.serviceTypeId || undefined,
          serviceCategoryId: line.queueMeta.serviceCategoryId || undefined,
          userLat: line.queueMeta.userLat,
          userLng: line.queueMeta.userLng,
        });
        if (assignRes.technicianId && !preferred) {
          techByGroup.set(line.sharedTechnicianGroupKey, assignRes.technicianId);
        }
      } catch {
        // Paid booking MUST never be deleted — flag for dispatch/admin review if slot raced
        await db
          .doc(`bookings/${line.bookingId}`)
          .update({
            assignmentNeedsReview: true,
            updatedAt: FieldValue.serverTimestamp(),
          })
          .catch(() => undefined);
      }
    }

    // Update customer counters & saved addresses asynchronously (non-blocking)
    if (customerId) {
      void (async () => {
        try {
          const custRef = db.doc(`customers/${customerId}`);
          const custSnap = await custRef.get();
          const custData = (custSnap.data() || {}) as Record<string, unknown>;
          const existingAddrs = Array.isArray(custData.addresses) ? custData.addresses : [];
          const savedAddr = data.savedAddress as Parameters<typeof upsertSavedAddress>[1] | undefined;
          const nextAddresses = savedAddr
            ? upsertSavedAddress(existingAddrs as Parameters<typeof upsertSavedAddress>[0], savedAddr)
            : existingAddrs;
          await custRef.set(
            {
              totalBookings: FieldValue.increment(lines.length),
              ...(savedAddr ? { lastUsedAddress: savedAddr, addresses: nextAddresses } : {}),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
        } catch {
          /* non-fatal */
        }
      })();
    }

    // Customer & Admin notifications (non-blocking)
    const first = lines[0]!;
    void sendBookingNotification({
      eventType: "created",
      bookingId: first.bookingId,
      customerId,
      technicianId: "",
      serviceName: summaryName,
      bookingCode: first.bookingCode,
      audience: "customer",
    }).catch(() => undefined);

    void notifyAdmins({
      eventType: "new_booking",
      category: "booking",
      bookingId: first.bookingId,
      customerId,
      title: "New Paid Online Booking",
      body: `${String(data.customerName || "Customer")} booked ${summaryName} (₹${totalAmount.toLocaleString("en-IN")} PAID) for ${scheduledDate} ${scheduledTime}.`,
      link: `/bookings?bookingId=${encodeURIComponent(first.bookingId)}`,
      dedupeKey: `admin_paid_intent_${intentId}`,
    }).catch(() => undefined);
  }

  return {
    ok: true,
    alreadyCompleted,
    applied: !alreadyCompleted,
    intentId,
    bookingId: bookingIds[0] || "",
    bookingIds,
    bookingCode: bookingCodes[0] || "",
    bookingCodes,
    serviceName: summaryName,
    scheduledDate,
    scheduledTime,
    totalAmount,
  };
}
