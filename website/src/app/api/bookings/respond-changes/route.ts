import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { callerOwnsBooking, requireApiCaller } from "@/lib/server/auth";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { financeFromBooking } from "@/lib/server/finance/fromBooking";
import { sendBookingNotification } from "@/lib/notifications/send";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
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
          extrasApprovalRequest: {
            ...ear,
            status: "rejected",
            resolvedAt: nowIso,
            ...(body.rejectionReason ? { rejectionReason: String(body.rejectionReason).trim() } : {}),
          },
          lifecycleStatus: LIFECYCLE.WORK_IN_PROGRESS,
          changeRequestHistory: FieldValue.arrayUnion({
            id: `chg_${Date.now()}`,
            decision: "rejected",
            resolvedAt: nowIso,
            resolvedBy: caller.uid,
            rejectionReason: String(body.rejectionReason || "").trim(),
          }),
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

      const nextAddOns = [...prevAddOns, ...markApproved(ear.proposedAddOnServices)];
      const nextAdditional = [...prevAdditional, ...markApproved(ear.proposedAdditionalServices)];
      const nextSpare = [...prevSpare, ...markApproved(ear.proposedSpareParts)];

      const rep = ear.replacementService as Record<string, unknown> | undefined;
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
              serviceId: rep.serviceId || booking.serviceId,
              serviceName: rep.serviceName || booking.serviceName,
              servicePrice: nextServicePrice,
              amount: nextServicePrice,
              ...(rep.imageUrl ? { serviceImage: rep.imageUrl } : {}),
            }
          : { servicePrice: nextServicePrice }),
        addOnServices: nextAddOns,
        additionalServices: nextAdditional,
        spareParts: nextSpare,
      };

      const finance = financeFromBooking({
        booking: mergedBooking,
        settingsGeneral,
        settingsInvoice,
      });

      const existingPayment = (booking.payment as Record<string, unknown> | undefined) || {};
      const paymentUpdate =
        String(existingPayment.status || "").toUpperCase() !== "PAID"
          ? {
              payment: {
                ...existingPayment,
                amount: finance.finalAmount,
              },
            }
          : {};

      tx.update(bookingRef, {
        originalBookingAmount:
          booking.originalBookingAmount ?? booking.servicePrice ?? booking.amount ?? 0,
        ...(rep
          ? {
              serviceId: rep.serviceId || booking.serviceId,
              serviceName: rep.serviceName || booking.serviceName,
              servicePrice: nextServicePrice,
              amount: nextServicePrice,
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
        extrasApprovalRequest: {
          ...ear,
          status: "approved",
          resolvedAt: nowIso,
        },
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
      await sendBookingNotification({
        eventType: decision === "approved" ? "add_on_approved" : "add_on_rejected",
        bookingId,
        customerId: String(bookingDataSnapshot.customerId || ""),
        technicianId: String(bookingDataSnapshot.technicianId || ""),
        serviceName: String(bookingDataSnapshot.serviceName || ""),
        bookingCode: String(bookingDataSnapshot.bookingCode || ""),
        audience: "technician",
        force: true,
      }).catch(() => undefined);
    }

    return jsonWithCors(req, { ok: true, decision, alreadyResolved });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Failed to update change request") },
      { status },
    );
  }
}
