import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { clientMessageForAdminFailure, logSafeFirebaseAdminFailure } from "@/lib/firebase/adminErrors";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { adminCredentialFailure, callerOwnsBooking, requireApiCaller } from "@/lib/server/auth";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { financeFromBooking } from "@/lib/server/finance/fromBooking";
import { sendBookingNotification } from "@/lib/notifications/send";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/** Strips undefined keys from plain objects/arrays before writing to Firestore. */
function stripUndefinedPlain<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedPlain(item)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (v !== undefined) {
          out[k] = stripUndefinedPlain(v);
        }
      }
      return out as T;
    }
  }
  return value;
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      decision?: "approved" | "rejected" | "approve" | "reject";
      rejectionReason?: string;
    };

    const bookingId = String(body.bookingId || "").trim();
    const rawDecision = String(body.decision || "").toLowerCase();
    const decision: "approved" | "rejected" | null =
      rawDecision === "approved" || rawDecision === "approve"
        ? "approved"
        : rawDecision === "rejected" || rawDecision === "reject"
          ? "rejected"
          : null;

    if (!bookingId || !decision) {
      return jsonWithCors(req, { error: "bookingId and decision are required." }, { status: 400 });
    }

    const db = getAdminDb();
    const [genSnap, invSnap] = await Promise.all([
      db.doc("settings/general").get(),
      db.doc("settings/invoice").get(),
    ]);
    const settingsGeneral = (genSnap.data() || {}) as Record<string, unknown>;
    const settingsInvoice = (invSnap.data() || {}) as Record<string, unknown>;

    const bookingRef = db.doc(`bookings/${bookingId}`);
    let bookingDataSnapshot: Record<string, unknown> = {};
    let alreadyResolved = false;

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(bookingRef);
      if (!snap.exists) {
        throw Object.assign(new Error("Booking not found"), { status: 404 });
      }
      const booking = (snap.data() || {}) as Record<string, unknown>;
      bookingDataSnapshot = booking;

      if (
        caller.role !== "admin" &&
        caller.role !== "internal" &&
        !callerOwnsBooking(caller, booking)
      ) {
        throw Object.assign(
          new Error("Only the booking customer or admin can respond to requested changes."),
          { status: 403 },
        );
      }

      const bookingStatusLower = String(booking.status || "").toLowerCase();
      const bookingLifecycleUpper = String(booking.lifecycleStatus || "").toUpperCase();
      if (
        bookingStatusLower === "cancelled" ||
        bookingStatusLower === "canceled" ||
        bookingStatusLower === "completed" ||
        bookingStatusLower === "visit only" ||
        bookingStatusLower === "visit_only" ||
        bookingLifecycleUpper === LIFECYCLE.VISIT_ONLY
      ) {
        throw Object.assign(
          new Error(`Cannot respond to change request on a ${booking.status || "closed"} booking.`),
          { status: 409 },
        );
      }

      const ear = booking.extrasApprovalRequest as Record<string, unknown> | undefined;
      if (!ear || typeof ear !== "object") {
        throw Object.assign(new Error("No pending change request found."), { status: 400 });
      }
      const curSt = String(ear.status || "").toLowerCase();
      if (curSt === "approved" || curSt === "rejected") {
        alreadyResolved = true;
        return;
      }

      const nowIso = new Date().toISOString();
      if (decision === "rejected") {
        tx.update(bookingRef, {
          extrasApprovalRequest: stripUndefinedPlain({
            ...ear,
            status: "rejected",
            resolvedAt: nowIso,
            ...(body.rejectionReason ? { rejectionReason: String(body.rejectionReason).trim() } : {}),
          }),
          lifecycleStatus: LIFECYCLE.WORK_IN_PROGRESS,
          changeRequestHistory: FieldValue.arrayUnion(
            stripUndefinedPlain({
              id: String(ear.id || `chg_${Date.now()}`),
              decision: "rejected",
              resolvedAt: nowIso,
              resolvedBy: caller.uid,
              rejectionReason: String(body.rejectionReason || "").trim(),
              replacementService: ear.replacementService || null,
              proposedAdditionalServices: ear.proposedAdditionalServices || [],
              proposedSpareParts: ear.proposedSpareParts || [],
              proposedNewTotal: ear.proposedNewTotal ?? null,
              notes: ear.notes || "",
            }),
          ),
          updatedAt: FieldValue.serverTimestamp(),
        });
        return;
      }

      const markApproved = (rows: unknown) =>
        Array.isArray(rows)
          ? rows.map((r) =>
              r && typeof r === "object" ? { ...(r as Record<string, unknown>), approvalStatus: "approved" } : r,
            )
          : [];

      const prevAddOns = Array.isArray(booking.addOnServices) ? booking.addOnServices : [];
      const prevAdditional = Array.isArray(booking.additionalServices) ? booking.additionalServices : [];
      const prevSpare = Array.isArray(booking.spareParts) ? booking.spareParts : [];

      const nextAddOns = stripUndefinedPlain([...prevAddOns, ...markApproved(ear.proposedAddOnServices)]);
      const nextAdditional = stripUndefinedPlain([
        ...prevAdditional,
        ...markApproved(ear.proposedAdditionalServices),
      ]);
      const nextSpare = stripUndefinedPlain([...prevSpare, ...markApproved(ear.proposedSpareParts)]);

      const rawRep = ear.replacementService;
      const rep =
        rawRep &&
        typeof rawRep === "object" &&
        (Boolean((rawRep as Record<string, unknown>).serviceId) ||
          Boolean((rawRep as Record<string, unknown>).serviceName))
          ? (rawRep as Record<string, unknown>)
          : undefined;
      const nextServicePrice = rep && Number(rep.price) > 0
        ? Number(rep.price)
        : Number(booking.servicePrice ?? booking.amount ?? 0);

      const mergedBooking: Record<string, unknown> = {
        ...booking,
        economicsSnapshotAt: null,
        originalBookingAmount:
          booking.originalBookingAmount ?? booking.servicePrice ?? booking.amount ?? 0,
        ...(rep
          ? {
              serviceId: rep.serviceId || booking.serviceId || "",
              serviceName: rep.serviceName || booking.serviceName || "Service",
              servicePrice: nextServicePrice,
              amount: nextServicePrice,
              variationId: rep.variationId || null,
              variationName: rep.variationName || null,
              serviceVariationId: rep.variationId || null,
              serviceVariationTitle: rep.variationName || null,
              variationImage: rep.variationImage || null,
              serviceVariationImage: rep.variationImage || null,
              ...(rep.imageUrl ? { serviceImage: rep.imageUrl } : {}),
            }
          : { servicePrice: nextServicePrice }),
        addOnServices: nextAddOns,
        additionalServices: nextAdditional,
        spareParts: nextSpare,
      };

      const finance = stripUndefinedPlain(
        financeFromBooking({
          booking: mergedBooking,
          settingsGeneral,
          settingsInvoice,
        }),
      );

      const existingPayment =
        booking.payment && typeof booking.payment === "object"
          ? (booking.payment as Record<string, unknown>)
          : {};
      const paymentUpdate =
        String(existingPayment.status || "").toUpperCase() !== "PAID"
          ? stripUndefinedPlain({
              payment: {
                ...existingPayment,
                amount: finance.finalAmount,
              },
            })
          : {};

      tx.update(bookingRef, {
        originalBookingAmount:
          booking.originalBookingAmount ?? booking.servicePrice ?? booking.amount ?? 0,
        ...(rep
          ? {
              serviceId: rep.serviceId || booking.serviceId || "",
              serviceName: rep.serviceName || booking.serviceName || "Service",
              servicePrice: nextServicePrice,
              amount: nextServicePrice,
              variationId: rep.variationId || null,
              variationName: rep.variationName || null,
              serviceVariationId: rep.variationId || null,
              serviceVariationTitle: rep.variationName || null,
              variationImage: rep.variationImage || null,
              serviceVariationImage: rep.variationImage || null,
              selectedVariations: rep.variationId
                ? [
                    {
                      variationId: rep.variationId,
                      id: rep.variationId,
                      title: rep.variationName || "",
                      name: rep.variationName || "",
                      price: nextServicePrice,
                      imageUrl: rep.variationImage || rep.imageUrl || null,
                    },
                  ]
                : [],
              ...(rep.imageUrl ? { serviceImage: rep.imageUrl } : {}),
            }
          : {}),
        addOnServices: nextAddOns,
        additionalServices: nextAdditional,
        spareParts: nextSpare,
        addedServicesAmount: finance.addedServicesAmount,
        sparePartValue: finance.sparePartValue,
        sparePartsAmount: finance.sparePartValue,
        platformFeePercent: finance.platformFeePercent,
        addonFeePercent: finance.addonFeePercent,
        sparePartCommissionPercent: finance.sparePartCommissionPercent,
        platformFeeAmount: finance.platformFeeAmount,
        addonFeeAmount: finance.addonFeeAmount,
        sparePartFeeAmount: finance.sparePartFeeAmount,
        technicianServiceEarning: finance.technicianServiceEarning,
        technicianAddonEarning: finance.technicianAddonEarning,
        technicianSpareEarning: finance.technicianSpareEarning,
        technicianFinalEarning: finance.technicianFinalEarning,
        technicianPayout: finance.technicianFinalEarning,
        partnerPayout: finance.technicianFinalEarning,
        technicianEarning: finance.technicianFinalEarning,
        companyEarnings: finance.companyEarnings,
        platformFinalEarning: finance.companyEarnings,
        finalBookingAmount: finance.finalAmount,
        customerTotal: finance.finalAmount,
        totalAmount: finance.finalAmount,
        finalAmount: finance.finalAmount,
        quotedFinalAmount: finance.finalAmount,
        financeSnapshot: finance,
        ...paymentUpdate,
        extrasApprovalRequest: stripUndefinedPlain({
          ...ear,
          status: "approved",
          resolvedAt: nowIso,
        }),
        changeRequestHistory: FieldValue.arrayUnion({
          id: `chg_${Date.now()}`,
          decision: "approved",
          resolvedAt: nowIso,
          resolvedBy: caller.uid,
          newTotal: finance.finalAmount,
        }),
        lifecycleStatus: LIFECYCLE.WORK_IN_PROGRESS,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    if (!alreadyResolved) {
      const eventType = decision === "approved" ? "add_on_approved" : "add_on_rejected";
      await sendBookingNotification({
        eventType,
        bookingId,
        customerId: String(bookingDataSnapshot.customerId || ""),
        technicianId: String(bookingDataSnapshot.technicianId || ""),
        serviceName: String(bookingDataSnapshot.serviceName || ""),
        bookingCode: String(bookingDataSnapshot.bookingCode || ""),
        audience: "technician",
        force: true,
      }).catch(() => undefined);
      const { notifyAdmins } = await import("@/lib/notifications/admin-notify");
      await notifyAdmins({
        eventType,
        category: "booking",
        title: `Add-On ${decision === "approved" ? "Approved" : "Rejected"} (${String(bookingDataSnapshot.bookingCode || bookingId.slice(0, 8))})`,
        body: `Customer ${decision === "approved" ? "approved" : "rejected"} add-on update for ${String(bookingDataSnapshot.serviceName || "booking")}.`,
        bookingId,
        customerId: String(bookingDataSnapshot.customerId || ""),
        technicianId: String(bookingDataSnapshot.technicianId || ""),
        link: "/bookings",
      }).catch(() => undefined);
    }

    return jsonWithCors(req, { ok: true, decision, alreadyResolved });
  } catch (err: unknown) {
    const serverCreds = adminCredentialFailure(err);
    const status = serverCreds ? 503 : Number((err as { status?: number })?.status) || 500;
    if (serverCreds) {
      logSafeFirebaseAdminFailure(err, "api/bookings/respond-changes");
    } else if (status >= 500) {
      console.error("[api/bookings/respond-changes]", err);
    }
    return jsonWithCors(
      req,
      {
        error: serverCreds
          ? clientMessageForAdminFailure(err)
          : publicErrorMessage(err, "Failed to update change request"),
      },
      { status },
    );
  }
}
