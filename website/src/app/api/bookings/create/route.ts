import { NextRequest } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import {
  calculateCartPricing,
  calculateTransactionFinance,
  resolveFinancialSettings,
} from "@/lib/server/finance";
import { resolveCatalogServicePriceFromData } from "@/lib/server/finance/catalogPrice";
import { evaluateCouponData } from "@/lib/server/finance/loadCoupon";
import { calculatePartnerEconomics, type CheckoutQuoteLine } from "@/lib/pricing";
import { lockedBookingPriceFields, snapshotFromQuoteLine } from "@/lib/pricing/approvalSnapshot";
import { bookingPaymentFields, type PaymentPreference } from "@/lib/booking/paymentFields";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { generateBookingCode } from "@/lib/booking/booking-code";
import { buildFullAddress, addressFormToBookingAddress, type AddressForm } from "@/lib/booking/address";
import { parseDurationMinutes } from "@/lib/booking/duration";
import { isPastDateKey, isSlotPast, resolveBookingSlot } from "@/lib/booking/slots";
import {
  getSlotIndicesForTimeWindow,
  scheduledAtFromMinutesIst,
  slotLabelFromIndex,
} from "@/lib/booking/technician-slots";
import { canClaimRevisit, normalizeRevisitPolicy } from "@/lib/booking/revisit";
import { bookingAddressFromForm, upsertSavedAddress } from "@/lib/booking/saved-addresses";
import {
  getActiveVariations,
  getServiceImage,
  getServiceName,
  normalizeVariation,
} from "@/lib/services/helpers";
import type { BookingDraft, ServiceDoc } from "@/lib/booking/types";
import { assignPartner } from "@/lib/server/assignment/assignPartner";
import { assertServicesNotComingSoon } from "@/lib/server/comingSoonGuard";
import { sendBookingNotification } from "@/lib/notifications/send";

export const runtime = "nodejs";
export const maxDuration = 30;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Authoritative server-side customer booking creation.
 * - Recomputes v3 pricing, variation prices, convenience fees & coupons from Firestore (never trusts client amounts).
 * - Enforces free-revisit eligibility & decrements revisitRemaining atomically in a transaction.
 * - Creates booking + assignment queue item and executes transactional slot locking via Admin SDK.
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    if (caller.role === "internal") {
      return jsonWithCors(req, { error: "Not allowed" }, { status: 403 });
    }
    const customerId = caller.uid;

    const body = (await req.json().catch(() => ({}))) as {
      serviceId?: string;
      customerName?: string;
      customerPhone?: string;
      customerEmail?: string;
      draft?: BookingDraft;
      notes?: string;
      revisitFromBookingId?: string;
      promoCode?: string;
      preferredTechnicianId?: string;
      preferredTechnicianIds?: string[];
      quantity?: number;
      paymentPreference?: PaymentPreference;
      cartContextLines?: Array<{
        lineId?: string;
        serviceId?: string;
        variationId?: string;
        quantity?: number;
      }>;
      targetLineId?: string;
    };

    const serviceId = String(body.serviceId || body.draft?.serviceId || "").trim();
    const draft = body.draft;
    if (!serviceId || !draft || !draft.dateKey) {
      return jsonWithCors(req, { error: "Missing serviceId or booking draft" }, { status: 400 });
    }

    const slot = resolveBookingSlot(draft.slotId, draft.slotIndex);
    if (!slot) {
      return jsonWithCors(req, { error: "Invalid time slot selected." }, { status: 400 });
    }

    const db = getAdminDb();
    const [svcSnap, genSnap, invSnap, varSnap, custSnap] = await Promise.all([
      db.doc(`services/${serviceId}`).get(),
      db.doc("settings/general").get(),
      db.doc("settings/invoice").get(),
      db.collection("variations").where("serviceId", "==", serviceId).get(),
      db.doc(`customers/${customerId}`).get(),
    ]);

    if (!svcSnap.exists) {
      return jsonWithCors(req, { error: "Service not found." }, { status: 404 });
    }
    await assertServicesNotComingSoon(db, [serviceId]);

    const rawSvcData = (svcSnap.data() || {}) as Record<string, unknown>;
    const service = { id: svcSnap.id, ...rawSvcData } as ServiceDoc;
    const customerData = (custSnap.data() || {}) as Record<string, unknown>;

    const customerName = String(body.customerName || customerData.name || "Customer").trim();
    const customerPhone = String(body.customerPhone || customerData.phone || "").trim();
    const customerEmail = String(body.customerEmail || customerData.email || "").trim();

    const durationMinutes =
      draft.durationMinutes != null && Number(draft.durationMinutes) > 0
        ? Math.min(600, Math.round(Number(draft.durationMinutes)))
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
        ? draft.reservedSlotIndices.map(Number).filter((n) => Number.isFinite(n) && n >= 1)
        : Array.isArray(slot.touchedSlotIndices) && slot.touchedSlotIndices.length > 0
          ? slot.touchedSlotIndices
          : getSlotIndicesForTimeWindow(startMin, endMin);

    if (isPastDateKey(draft.dateKey)) {
      return jsonWithCors(req, { error: "Cannot book a past date." }, { status: 400 });
    }
    if (
      isSlotPast(draft.dateKey, {
        ...slot,
        startMin,
        endMin,
        durationMinutes,
      })
    ) {
      return jsonWithCors(
        req,
        { error: "This time slot has already passed. Please choose a future slot." },
        { status: 400 },
      );
    }

    const bookingAddress = addressFormToBookingAddress(draft.address as AddressForm);
    const userLat = Number(bookingAddress.lat);
    const userLng = Number(bookingAddress.lng);
    if (!Number.isFinite(userLat) || !Number.isFinite(userLng)) {
      return jsonWithCors(
        req,
        { error: "Location coordinates are required. Use current location or confirm your address." },
        { status: 400 },
      );
    }

    const scheduledAtDate = scheduledAtFromMinutesIst(draft.dateKey, startMin);
    if (Number.isNaN(scheduledAtDate.getTime())) {
      return jsonWithCors(req, { error: "Invalid booking date." }, { status: 400 });
    }

    const categoryId = String(service.categoryId ?? service.category_id ?? "").trim();
    const serviceTypeId = String(service.serviceTypeId || "").trim();
    const serviceCategoryId = String(service.serviceCategoryId || "").trim();
    const variationId = draft.variationId?.trim() ?? "";

    // Merge embedded & collection variations
    let activeVariations = getActiveVariations(service);
    if (!varSnap.empty) {
      const extra = varSnap.docs
        .map((d) => normalizeVariation({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .filter((v): v is NonNullable<typeof v> => Boolean(v));
      if (extra.length) activeVariations = extra;
    }

    const revisitFrom = String(body.revisitFromBookingId || "").trim();
    let revisitTechnicianId = String(body.preferredTechnicianId || "").trim();
    const bookingRef = db.collection("bookings").doc();
    const bookingId = bookingRef.id;
    const bookingCode = generateBookingCode(8);
    let revisitDecremented = false;

    // Validate & compute authoritative v3 pricing server-side
    let priced: CheckoutQuoteLine | null = null;
    let approvalSnapshot: ReturnType<typeof snapshotFromQuoteLine> | null = null;
    let selectedVariations: Array<{
      variationId: string;
      title: string;
      price: number;
      quantity: number;
    }> = [];
    let servicePrice = 0;
    let discountAmount = 0;
    const promoCode = revisitFrom ? "" : String(body.promoCode || "").trim().toUpperCase();

    if (!revisitFrom) {
      const qty = Math.max(1, Math.min(50, Math.round(Number(body.quantity) || 1)));
      const settings = resolveFinancialSettings(
        (genSnap.data() || {}) as Record<string, unknown>,
        (invSnap.data() || {}) as Record<string, unknown>,
        { financeFormulaVersion: "v3" },
      );

      // Compute whole-cart quote when cartContextLines is supplied so category-wise convenience fees match
      const svcDataWithVars: Record<string, unknown> = {
        ...rawSvcData,
        ...(activeVariations.length > 0 ? { variations: activeVariations } : {}),
      };
      const contextLines =
        Array.isArray(body.cartContextLines) && body.cartContextLines.length > 0
          ? body.cartContextLines.slice(0, 30)
          : [{ lineId: body.targetLineId || "target", serviceId, variationId, quantity: qty }];

      const loadedDocs = new Map<string, Record<string, unknown>>([[serviceId, svcDataWithVars]]);
      const otherIds = [
        ...new Set(
          contextLines
            .map((l) => String(l.serviceId || "").trim())
            .filter((id) => id && !loadedDocs.has(id)),
        ),
      ];
      if (otherIds.length > 0) {
        const [otherSnaps, otherVarSnaps] = await Promise.all([
          db.getAll(...otherIds.map((id) => db.doc(`services/${id}`))),
          Promise.all(
            otherIds.map((id) => db.collection("variations").where("serviceId", "==", id).get()),
          ),
        ]);
        for (let i = 0; i < otherIds.length; i += 1) {
          const snap = otherSnaps[i];
          if (!snap.exists) continue;
          const vDocs = otherVarSnaps[i].docs
            .map((d) => normalizeVariation({ id: d.id, ...(d.data() as Record<string, unknown>) }))
            .filter((v): v is NonNullable<typeof v> => Boolean(v));
          loadedDocs.set(otherIds[i], {
            ...(snap.data() as Record<string, unknown>),
            ...(vDocs.length > 0 ? { variations: vDocs } : {}),
          });
        }
      }

      const pricedInputs = contextLines.map((line, idx) => {
        const lid = String(line.serviceId || "").trim();
        const docData = loadedDocs.get(lid);
        if (!docData) {
          throw Object.assign(new Error(`Service not found: ${lid}`), { status: 404 });
        }
        const catPrice = resolveCatalogServicePriceFromData(lid, docData, {
          variationId: String(line.variationId || "").trim(),
          quantity: line.quantity,
        });
        return {
          lineId: String(line.lineId || `line_${idx}`),
          categoryId: String(docData.categoryId ?? docData.category_id ?? "").trim(),
          unitPrice: catPrice.unitPrice,
          quantity: catPrice.quantity,
          serviceId: lid,
          variationId: String(line.variationId || "").trim(),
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

      let targetIdx = body.targetLineId
        ? pricedInputs.findIndex((l) => l.lineId === body.targetLineId)
        : pricedInputs.findIndex((l) => l.serviceId === serviceId && l.variationId === variationId);
      if (targetIdx < 0) targetIdx = 0;

      const targetLine = cart.lines[targetIdx]!;
      const targetMeta = pricedInputs[targetIdx]!;

      let coupon = null;
      if (promoCode) {
        const [couponQ, offerQ] = await Promise.all([
          db.collection("coupons").where("code", "==", promoCode).limit(1).get(),
          db.collection("offers").where("code", "==", promoCode).limit(1).get(),
        ]);
        const couponDoc = !couponQ.empty
          ? (couponQ.docs[0].data() as Record<string, unknown>)
          : !offerQ.empty
            ? (offerQ.docs[0].data() as Record<string, unknown>)
            : null;
        const evalRes = evaluateCouponData(
          promoCode,
          couponDoc,
          targetLine.serviceAmount + targetLine.convenienceFee,
        );
        if (!evalRes.valid) {
          return jsonWithCors(req, { error: evalRes.message || "Invalid coupon code." }, { status: 400 });
        }
        coupon = evalRes;
      }

      const snap = calculateTransactionFinance({
        formulaVersion: "v3",
        serviceAmount: targetLine.serviceAmount,
        customerConvenienceFee: targetLine.convenienceFee,
        visitingCharge: targetLine.visitingCharge,
        addedServicesAmount: 0,
        sparePartsAmount: 0,
        coupon,
        platformFeePercent: settings.serviceCommissionPercent,
        addonFeePercent: settings.additionalServiceCommissionPercent,
        sparePartCommissionPercent: settings.sparePartCommissionPercent,
        gstPercent: 0,
        spareParts: [],
      });

      const quoteLine: CheckoutQuoteLine = {
        lineId: targetMeta.lineId,
        serviceId: targetMeta.serviceId,
        variationId: targetMeta.variationId,
        categoryId: targetLine.categoryId,
        quantity: targetLine.quantity,
        convenienceRate: targetLine.convenienceRate,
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
      priced = quoteLine;
      approvalSnapshot = snapshotFromQuoteLine(quoteLine);
      servicePrice = approvalSnapshot.serviceAmount;
      discountAmount = Math.max(0, Math.round(snap.discount * 100) / 100);

      if (service.hasVariations || activeVariations.length > 0) {
        if (!variationId) {
          return jsonWithCors(req, { error: "Select a service option." }, { status: 400 });
        }
        const match = activeVariations.find((v) => String(v.id) === variationId);
        if (!match) {
          return jsonWithCors(req, { error: "Invalid service option." }, { status: 400 });
        }
        selectedVariations = [
          {
            variationId: match.id,
            title: match.title,
            price: approvalSnapshot.items[0]?.unitPrice ?? targetMeta.unitPrice,
            quantity: approvalSnapshot.items[0]?.quantity || targetMeta.quantity,
          },
        ];
      }
    }

    const catSnap = categoryId ? await db.doc(`categories/${categoryId}`).get() : null;
    const categoryName = String(
      catSnap?.data()?.name || (service as { categoryName?: string }).categoryName || "Category",
    ).trim();
    const fullAddress = buildFullAddress(draft.address as AddressForm);
    const slotLabel =
      String(draft.scheduledSlotLabel ?? "").trim() || slot.label || slotLabelFromIndex(slot.slotIndex);
    const serviceImg = getServiceImage(service) || "";
    const snapRates = (priced?.snapshot ?? {}) as Record<string, unknown>;

    const buildPayload = (revisitParentTech?: string): Record<string, unknown> => ({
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
      scheduleSlotIndex: slot.slotIndex,
      slotStartHour: slot.startHour,
      date: draft.dateKey,
      time: slotLabel,
      slot: slotLabel,
      bookingDate: draft.dateKey,
      ...(promoCode ? { promoCode } : {}),
      ...(discountAmount > 0 ? { discountAmount } : {}),
      notes: body.notes?.trim() ?? (revisitFrom ? "Free revisit claim" : ""),
      addOnServices: [],
      status: "New",
      lifecycleStatus: LIFECYCLE.BOOKING_CREATED,
      ...bookingPaymentFields({
        preference: body.paymentPreference || "PAY_LATER",
        amount: priced ? Number(priced.customer.customerTotal) || 0 : 0,
        isRevisit: Boolean(revisitFrom),
      }),
      bookingCode,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      ...(selectedVariations.length ? { selectedVariations } : {}),
      ...(revisitFrom
        ? {
            isRevisit: true,
            parentBookingId: revisitFrom,
            originalBookingId: revisitFrom,
            revisitReason: "Customer claimed free revisit",
            ...(revisitParentTech ? { preferredTechnicianId: revisitParentTech } : {}),
          }
        : (() => {
            const rawPolicy =
              (service as { revisitPolicy?: Record<string, unknown> }).revisitPolicy || null;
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
    });

    // Atomically create booking + decrement parent revisit counter when claiming a free revisit
    await db.runTransaction(async (tx) => {
      let resolvedTech = revisitTechnicianId;
      if (revisitFrom) {
        const parentRef = db.doc(`bookings/${revisitFrom}`);
        const parentSnap = await tx.get(parentRef);
        if (!parentSnap.exists) {
          throw Object.assign(new Error("Original booking not found for revisit."), { status: 404 });
        }
        const parent = {
          id: parentSnap.id,
          ...(parentSnap.data() as Record<string, unknown>),
        } as Record<string, unknown> & { id: string };
        if (String(parent.customerId || "") !== customerId) {
          throw Object.assign(new Error("You can only claim revisits on your own bookings."), {
            status: 403,
          });
        }
        const svcPolicy = (service as { revisitPolicy?: Record<string, unknown> }).revisitPolicy;
        if (!canClaimRevisit(parent, svcPolicy)) {
          throw Object.assign(new Error("No free revisits remaining on this booking."), {
            status: 409,
          });
        }
        resolvedTech = String(
          parent.technicianId || parent.assignedTechnicianId || parent.techId || "",
        ).trim();
        if (!resolvedTech) {
          throw Object.assign(new Error("Previous technician not found for this booking."), {
            status: 409,
          });
        }
        revisitTechnicianId = resolvedTech;

        const history = Array.isArray(parent.revisitHistory) ? [...parent.revisitHistory] : [];
        history.push({
          bookingId,
          bookingCode,
          claimedAt: new Date().toISOString(),
          technicianId: resolvedTech,
        });
        const remainingRaw =
          parent.revisitRemaining ?? parent.remainingRevisits ?? parent.freeRevisitsRemaining;
        const patch: Record<string, unknown> = {
          revisitHistory: history,
          updatedAt: FieldValue.serverTimestamp(),
        };
        if (remainingRaw != null && Number.isFinite(Number(remainingRaw))) {
          const next = Math.max(0, Math.round(Number(remainingRaw)) - 1);
          patch.revisitRemaining = next;
          patch.remainingRevisits = next;
          patch.freeRevisitsRemaining = next;
        }
        tx.update(parentRef, patch);
        revisitDecremented = true;
      }

      tx.set(bookingRef, buildPayload(resolvedTech || undefined));
      tx.set(db.doc(`partnerAssignmentQueue/${bookingId}`), {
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
        preferredTechnicianId: revisitTechnicianId || body.preferredTechnicianId || null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    // Atomic partner assignment & busy slot locking
    let assignedTechId: string | null = null;
    let finalStatus = "New";
    try {
      const preferred = revisitTechnicianId || String(body.preferredTechnicianId || "").trim();
      const preferredIds = Array.isArray(body.preferredTechnicianIds)
        ? body.preferredTechnicianIds.map((id) => String(id || "").trim()).filter(Boolean)
        : [];
      const assignRes = await assignPartner({
        bookingId,
        mode: preferred ? "specific" : "nearest",
        caller: { uid: "internal", role: "internal" },
        technicianId: preferred || undefined,
        preferredTechnicianIds: preferredIds.length ? preferredIds : undefined,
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
      assignedTechId = assignRes.technicianId ?? null;
      finalStatus = assignRes.status || "Assigned";
    } catch (assignErr) {
      const code = String((assignErr as { code?: string })?.code || "");
      if (
        code === "ALL_TECHS_BUSY" ||
        code === "PAST_SLOT" ||
        code === "NO_ELIGIBLE_PARTNER" ||
        code === "OUTSIDE_WORKING_HOURS" ||
        code === "DAILY_CAPACITY_REACHED"
      ) {
        // Roll back booking, queue doc, and parent revisit counter if decremented
        if (revisitFrom && revisitDecremented) {
          await db.runTransaction(async (tx) => {
            const pRef = db.doc(`bookings/${revisitFrom}`);
            const pSnap = await tx.get(pRef);
            if (!pSnap.exists) return;
            const p = pSnap.data() || {};
            const remainingRaw = p.revisitRemaining ?? p.remainingRevisits ?? p.freeRevisitsRemaining;
            const history = Array.isArray(p.revisitHistory)
              ? (p.revisitHistory as Array<{ bookingId?: string }>).filter((h) => h.bookingId !== bookingId)
              : [];
            const patch: Record<string, unknown> = { revisitHistory: history };
            if (remainingRaw != null && Number.isFinite(Number(remainingRaw))) {
              const restored = Math.max(0, Math.round(Number(remainingRaw)) + 1);
              patch.revisitRemaining = restored;
              patch.remainingRevisits = restored;
              patch.freeRevisitsRemaining = restored;
            }
            tx.update(pRef, patch);
          }).catch(() => undefined);
        }
        await Promise.all([
          bookingRef.delete().catch(() => undefined),
          db.doc(`partnerAssignmentQueue/${bookingId}`).delete().catch(() => undefined),
        ]);
        const msg =
          code === "PAST_SLOT"
            ? "This time slot has already passed. Please select a future slot."
            : code === "OUTSIDE_WORKING_HOURS"
              ? "Selected slot falls outside service working hours. Please pick another slot."
              : "This time slot is no longer available. Please choose another available slot.";
        return jsonWithCors(req, { error: msg, code }, { status: 409 });
      }
      // Transient failure — booking remains in queue for retry
    }

    // Update customer counters & saved addresses asynchronously (non-blocking)
    void (async () => {
      try {
        const savedAddress = {
          ...bookingAddressFromForm(draft.address as AddressForm),
          ...bookingAddress,
          fullAddress,
        };
        const existingAddrs = Array.isArray(customerData.addresses) ? customerData.addresses : [];
        const nextAddresses = upsertSavedAddress(
          existingAddrs as Parameters<typeof upsertSavedAddress>[0],
          savedAddress,
        );
        await db.doc(`customers/${customerId}`).set(
          {
            totalBookings: FieldValue.increment(1),
            lastUsedAddress: savedAddress,
            addresses: nextAddresses,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      } catch {
        /* non-fatal */
      }
    })();

    void sendBookingNotification({
      eventType: "created",
      bookingId,
      customerId,
      technicianId: "",
      serviceName: getServiceName(service),
      bookingCode,
      audience: "customer",
    }).catch(() => undefined);

    return jsonWithCors(req, {
      ok: true,
      bookingId,
      bookingCode,
      status: finalStatus,
      technicianId: assignedTechId,
      serviceName: getServiceName(service),
      scheduledDate: draft.dateKey,
      scheduledTime: slotLabel,
      totalAmount: priced ? Number(priced.customer.customerTotal) || 0 : servicePrice,
    });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    const code = (err as { code?: string })?.code;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not create booking."), ...(code ? { code } : {}) },
      { status },
    );
  }
}
