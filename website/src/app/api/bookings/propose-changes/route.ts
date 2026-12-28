import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import {
  requireApiCaller,
  requirePartnerBookingAccess,
} from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { financeFromBooking } from "@/lib/server/finance/fromBooking";
import { sendBookingNotification } from "@/lib/notifications/send";
import { getActiveVariations } from "@/lib/services/pricing";
import type { ServiceDoc } from "@/lib/booking/types";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

type CatalogQtyInput = {
  id: string;
  quantity?: number;
};

function normalizeQtyList(raw: unknown): Array<{ id: string; quantity: number }> {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, number>();
  for (const item of raw) {
    const rec = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const id = String(rec.id || rec.serviceId || rec.additionalServiceId || "").trim();
    if (!id) continue;
    const qty = Math.max(1, Math.min(20, Math.floor(Number(rec.quantity || 1))));
    byId.set(id, qty);
  }
  return Array.from(byId.entries()).map(([id, quantity]) => ({ id, quantity }));
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      skip?: boolean;
      replacementService?: { serviceId?: string; variationId?: string } | null;
      proposedAdditionalServices?: CatalogQtyInput[];
      proposedSpareParts?: CatalogQtyInput[];
      notes?: string;
    };

    const bookingId = String(body.bookingId || "").trim();
    if (!bookingId) {
      return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });
    }

    const db = getAdminDb();
    await assertActivePartnerAccount(db, caller);

    const bookingRef = db.doc(`bookings/${bookingId}`);
    const snap = await bookingRef.get();
    if (!snap.exists) {
      return jsonWithCors(req, { error: "Booking not found" }, { status: 404 });
    }

    const booking = (snap.data() || {}) as Record<string, unknown>;
    requirePartnerBookingAccess(caller, booking);

    const st = String(booking.status || "").toLowerCase();
    const lc = String(booking.lifecycleStatus || "").toUpperCase();
    if (
      st === "cancelled" ||
      st === "canceled" ||
      st === "completed" ||
      st === "visit only" ||
      st === "visit_only" ||
      lc === LIFECYCLE.VISIT_ONLY
    ) {
      return jsonWithCors(
        req,
        { error: `Cannot modify a ${booking.status || "closed"} booking.` },
        { status: 409 },
      );
    }

    if (body.skip === true) {
      await bookingRef.update({
        lifecycleStatus: LIFECYCLE.WORK_IN_PROGRESS,
        originalBookingAmount:
          booking.originalBookingAmount ??
          booking.servicePrice ??
          booking.amount ??
          0,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return jsonWithCors(req, { ok: true, skipped: true });
    }

    const repId = String(body.replacementService?.serviceId || "").trim();
    const repVariationId = String(body.replacementService?.variationId || "").trim();
    const additionalList = normalizeQtyList(body.proposedAdditionalServices);
    const spareList = normalizeQtyList(body.proposedSpareParts);

    if (!repId && additionalList.length === 0 && spareList.length === 0) {
      return jsonWithCors(
        req,
        { error: "Select a replacement service or at least one spare part / additional item, or tap Skip." },
        { status: 400 },
      );
    }

    // Resolve trusted booking category from backend booking/service data (never trust client)
    let permittedCategoryId = String(
      booking.categoryId || booking.category_id || "",
    ).trim();
    if (!permittedCategoryId && booking.serviceId) {
      const origSvcSnap = await db.doc(`services/${String(booking.serviceId).trim()}`).get();
      if (origSvcSnap.exists) {
        const origData = (origSvcSnap.data() || {}) as Record<string, unknown>;
        permittedCategoryId = String(
          origData.categoryId || origData.category_id || "",
        ).trim();
      }
    }

    const extractDocCategories = (d: Record<string, unknown>): string[] => {
      const out = new Set<string>();
      const single = String(d.categoryId || d.category_id || "").trim();
      if (single) out.add(single);
      for (const field of ["categoryIds", "categories", "linkedCategoryIds"]) {
        const val = d[field];
        if (Array.isArray(val)) {
          val.forEach((entry) => {
            const s = String(entry || "").trim();
            if (s) out.add(s);
          });
        }
      }
      return Array.from(out);
    };

    const matchesPermittedCategory = (d: Record<string, unknown>): boolean => {
      if (!permittedCategoryId) return false;
      const cats = extractDocCategories(d);
      return cats.includes(permittedCategoryId);
    };

    // Authoritative server catalog lookup (never trust client price or category)
    let replacementService: Record<string, unknown> | null = null;
    if (repId) {
      const svcSnap = await db.doc(`services/${repId}`).get();
      if (!svcSnap.exists) {
        return jsonWithCors(req, { error: "Selected main service was not found in catalog." }, { status: 404 });
      }
      const svcData = (svcSnap.data() || {}) as Record<string, unknown>;
      if (svcData.isActive === false || svcData.active === false) {
        return jsonWithCors(req, { error: "Selected main service is currently inactive." }, { status: 400 });
      }
      const svcStatus = String(svcData.status ?? "Active").trim().toLowerCase();
      if (svcStatus === "inactive" || svcStatus === "disabled" || svcStatus === "deleted") {
        return jsonWithCors(req, { error: "Selected main service is currently unavailable." }, { status: 400 });
      }
      if (!permittedCategoryId || !matchesPermittedCategory(svcData)) {
        return jsonWithCors(
          req,
          {
            error: "Replacement service does not belong to this booking's service category.",
            code: "CATEGORY_MISMATCH",
          },
          { status: 403 },
        );
      }

      const activeVars = getActiveVariations({ id: repId, ...(svcData as Partial<ServiceDoc>) });
      let matchedVar = repVariationId
        ? activeVars.find((v) => v.id === repVariationId) || null
        : null;

      if (!matchedVar && repVariationId) {
        const varDocSnap = await db.doc(`variations/${repVariationId}`).get();
        if (varDocSnap.exists) {
          const vd = (varDocSnap.data() || {}) as Record<string, unknown>;
          const belongToService = !vd.serviceId || String(vd.serviceId).trim() === repId;
          const vPrice = Number(vd.price ?? vd.amount);
          if (belongToService && Number.isFinite(vPrice) && vPrice >= 0) {
            matchedVar = {
              id: varDocSnap.id,
              title: String(vd.title ?? vd.name ?? "").trim(),
              price: vPrice,
              imageUrl: String(vd.imageUrl ?? vd.image ?? "").trim() || null,
            };
          }
        }
      }

      const requiresVariation = Boolean(svcData.hasVariations) || activeVars.length > 0;
      if ((requiresVariation || repVariationId) && !matchedVar) {
        return jsonWithCors(
          req,
          { error: "Please select a valid service variation before submitting." },
          { status: 400 },
        );
      }

      const baseSvcName = String(svcData.name || svcData.title || "Main Service").trim();
      const baseSvcImage = String(svcData.imageUrl || svcData.image || svcData.homeImage || "").trim();
      const newPrice = matchedVar
        ? Math.max(0, Number(matchedVar.price))
        : Math.max(0, Number(svcData.price ?? svcData.basePrice ?? svcData.amount ?? 0));
      const variationTitle = matchedVar ? String(matchedVar.title || matchedVar.name || "").trim() : "";
      const variationImg = matchedVar ? String(matchedVar.imageUrl || matchedVar.image || "").trim() : "";

      const prevPrice = Number(booking.servicePrice ?? booking.amount ?? 0);
      const prevVarName = String(
        booking.variationName || booking.variationTitle || "",
      ).trim();
      const prevVarId = String(booking.variationId || "").trim();

      replacementService = {
        serviceId: repId,
        serviceName: baseSvcName,
        ...(matchedVar
          ? {
              variationId: matchedVar.id,
              variationName: variationTitle,
              variationImage: variationImg || null,
              title: variationTitle ? `${baseSvcName} - ${variationTitle}` : baseSvcName,
            }
          : {
              variationId: null,
              variationName: null,
              variationImage: null,
              title: baseSvcName,
            }),
        previousServiceId: String(booking.serviceId || ""),
        previousServiceName: String(booking.serviceName || "Original Service"),
        ...(prevVarId ? { previousVariationId: prevVarId } : {}),
        ...(prevVarName ? { previousVariationName: prevVarName } : {}),
        previousPrice: prevPrice,
        price: newPrice,
        priceDifference: Math.round((newPrice - prevPrice) * 100) / 100,
        imageUrl: variationImg || baseSvcImage,
      };
    }

    const resolveCatalogItems = async (items: Array<{ id: string; quantity: number }>, kind: "spare" | "additional") => {
      if (items.length === 0) return [];
      const addSnaps = await db.getAll(...items.map((item) => db.doc(`additionalServices/${item.id}`)));
      const missingIndices = addSnaps
        .map((s, idx) => (!s.exists ? idx : -1))
        .filter((idx) => idx >= 0);
      const fallbackSnaps = missingIndices.length
        ? await db.getAll(...missingIndices.map((idx) => db.doc(`services/${items[idx]!.id}`)))
        : [];
      const fallbackByIdx = new Map<number, (typeof fallbackSnaps)[number]>();
      missingIndices.forEach((origIdx, fIdx) => fallbackByIdx.set(origIdx, fallbackSnaps[fIdx]!));

      const out: Array<Record<string, unknown>> = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i]!;
        const docSnap = addSnaps[i]?.exists ? addSnaps[i]! : fallbackByIdx.get(i);
        if (!docSnap?.exists) {
          throw Object.assign(new Error(`Catalog item ${item.id} not found`), { status: 404 });
        }
        const d = (docSnap.data() || {}) as Record<string, unknown>;
        if (d.isActive === false || d.active === false) {
          throw Object.assign(new Error(`Item ${String(d.title || d.name || item.id)} is inactive`), { status: 400 });
        }
        const itemStatus = String(d.status ?? "Active").trim().toLowerCase();
        if (itemStatus === "inactive" || itemStatus === "disabled" || itemStatus === "deleted") {
          throw Object.assign(new Error(`Item ${String(d.title || d.name || item.id)} is inactive`), { status: 400 });
        }
        if (!permittedCategoryId || !matchesPermittedCategory(d)) {
          throw Object.assign(
            new Error(
              `${String(d.title || d.name || "Selected item")} does not belong to this booking's permitted service category.`,
            ),
            { status: 403, code: "CATEGORY_MISMATCH" },
          );
        }
        const unitPrice = Math.max(0, Number(d.price ?? d.basePrice ?? 0));
        const lineTotal = Math.round(unitPrice * item.quantity * 100) / 100;
        const title = String(d.title || d.serviceName || d.name || (kind === "spare" ? "Spare Part" : "Additional Service")).trim();
        out.push({
          id: docSnap.id,
          additionalServiceId: docSnap.id,
          serviceId: docSnap.id,
          title,
          name: title,
          serviceName: title,
          unitPrice,
          price: lineTotal,
          lineTotal,
          quantity: item.quantity,
          itemKind: kind,
          imageUrl: String(d.imageUrl || d.image || ""),
        });
      }
      return out;
    };

    const proposedAdditionalServices = await resolveCatalogItems(additionalList, "additional");
    const proposedSpareParts = await resolveCatalogItems(spareList, "spare");

    const [genSnap, invSnap] = await Promise.all([
      db.doc("settings/general").get(),
      db.doc("settings/invoice").get(),
    ]);
    const settingsGeneral = (genSnap.data() || {}) as Record<string, unknown>;
    const settingsInvoice = (invSnap.data() || {}) as Record<string, unknown>;

    const prevAdditional = Array.isArray(booking.additionalServices) ? booking.additionalServices : [];
    const prevSpare = Array.isArray(booking.spareParts) ? booking.spareParts : [];

    const simulatedBooking: Record<string, unknown> = {
      ...booking,
      economicsSnapshotAt: null,
      servicePrice: replacementService ? replacementService.price : (booking.servicePrice ?? booking.amount),
      additionalServices: [...prevAdditional, ...proposedAdditionalServices],
      spareParts: [...prevSpare, ...proposedSpareParts],
    };
    const simulatedFinance = financeFromBooking({
      booking: simulatedBooking,
      settingsGeneral,
      settingsInvoice,
    });

    const nowIso = new Date().toISOString();
    const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const extrasApprovalRequest = {
      id: requestId,
      status: "pending",
      requestedAt: nowIso,
      requestedBy: caller.uid,
      notes: String(body.notes || "").trim(),
      ...(replacementService ? { replacementService } : {}),
      proposedAddOnServices: [],
      proposedAdditionalServices,
      proposedSpareParts,
      proposedNewTotal: simulatedFinance.finalAmount,
      proposedPartnerEarning: simulatedFinance.technicianFinalEarning,
      isEdit: Boolean(booking.extrasApprovalRequest),
    };

    await bookingRef.update({
      originalBookingAmount:
        booking.originalBookingAmount ??
        booking.servicePrice ??
        booking.amount ??
        0,
      extrasApprovalRequest,
      lifecycleStatus: LIFECYCLE.ADDITIONAL_APPROVAL,
      updatedAt: FieldValue.serverTimestamp(),
    });

    await sendBookingNotification({
      eventType: "add_on_approval_needed",
      bookingId,
      customerId: String(booking.customerId || ""),
      technicianId: String(booking.technicianId || ""),
      serviceName: String(booking.serviceName || ""),
      bookingCode: String(booking.bookingCode || ""),
      title: "Approval Needed: Service / Spare Parts Update",
      body: `Your partner proposed updates for ${String(booking.serviceName || "your service")}. New total: ₹${simulatedFinance.finalAmount}. Open to review & approve.`,
      audience: "customer",
      force: true,
    }).catch(() => undefined);

    const { notifyAdmins } = await import("@/lib/notifications/admin-notify");
    await notifyAdmins({
      eventType: "add_on_approval_needed",
      category: "booking",
      title: `Add-On Proposal (${String(booking.bookingCode || bookingId.slice(0, 8))})`,
      body: `Partner proposed updates for ${String(booking.serviceName || "booking")} (New total: ₹${simulatedFinance.finalAmount}).`,
      bookingId,
      customerId: String(booking.customerId || ""),
      technicianId: String(booking.technicianId || ""),
      link: "/bookings",
    }).catch(() => undefined);

    return jsonWithCors(req, {
      ok: true,
      extrasApprovalRequest,
      proposedFinance: {
        finalAmount: simulatedFinance.finalAmount,
        technicianFinalEarning: simulatedFinance.technicianFinalEarning,
      },
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Failed to send change request") },
      { status },
    );
  }
}
