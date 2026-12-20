import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller, requirePartnerBookingAccess } from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { sendBookingNotification } from "@/lib/notifications/send";

export const runtime = "nodejs";

const DEFAULT_VISIT_ONLY_CHARGE = 99;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Closes a booking as "Visit Only" after the customer rejects a proposed service/spare-parts quote.
 * Financial rules enforced strictly on the server:
 * - Customer pays only the admin-configured visit charge (default ₹99)
 * - Rejected main service & spare parts are NOT charged
 * - Company commission is ZERO (0)
 * - Partner receives 100% of the visit charge
 * - Creates a separate visit-only ledger/transaction entry idempotently
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      paymentMethod?: "CASH" | "ONLINE";
      notes?: string;
    };

    const bookingId = String(body.bookingId || "").trim();
    if (!bookingId) {
      return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });
    }

    const paymentMethod: "CASH" | "ONLINE" =
      String(body.paymentMethod || "CASH").toUpperCase() === "ONLINE" ? "ONLINE" : "CASH";

    const db = getAdminDb();
    await assertActivePartnerAccount(db, caller);

    const [genSnap] = await Promise.all([db.doc("settings/general").get()]);
    const settingsGeneral = (genSnap.data() || {}) as Record<string, unknown>;
    const configuredVisitCharge = Number(
      settingsGeneral.visitOnlyCharge ?? settingsGeneral.visitingCharge ?? DEFAULT_VISIT_ONLY_CHARGE,
    );
    const visitCharge =
      Number.isFinite(configuredVisitCharge) && configuredVisitCharge > 0
        ? Math.round(configuredVisitCharge * 100) / 100
        : DEFAULT_VISIT_ONLY_CHARGE;

    const bookingRef = db.doc(`bookings/${bookingId}`);
    const idempotencyKey = `visit_only:${bookingId}`;
    const eventRef = db.doc(`paymentEvents/${idempotencyKey}`);

    let customerId = "";
    let technicianId = "";
    let serviceName = "";
    let bookingCode = "";
    let alreadyClosed = false;

    await db.runTransaction(async (tx) => {
      const [eventSnap, snap] = await Promise.all([tx.get(eventRef), tx.get(bookingRef)]);
      if (!snap.exists) {
        throw Object.assign(new Error("Booking not found"), { status: 404 });
      }
      const booking = (snap.data() || {}) as Record<string, unknown>;
      requirePartnerBookingAccess(caller, booking);

      customerId = String(booking.customerId || "");
      technicianId = String(booking.technicianId || caller.uid || "").trim();
      serviceName = String(booking.serviceName || "Service");
      bookingCode = String(booking.bookingCode || bookingId.slice(0, 8));

      const curStatus = String(booking.status || "").toLowerCase();
      const curLifecycle = String(booking.lifecycleStatus || "").toUpperCase();
      if (eventSnap.exists || curLifecycle === LIFECYCLE.VISIT_ONLY || curStatus === "visit only") {
        alreadyClosed = true;
        return;
      }

      if (curStatus === "completed" || curStatus === "cancelled") {
        throw Object.assign(new Error(`Cannot close a ${curStatus} booking as visit-only.`), {
          status: 400,
        });
      }

      const ear = (booking.extrasApprovalRequest || {}) as Record<string, unknown>;
      const approvalStatus = String(ear.status || "").toLowerCase();
      if (approvalStatus !== "rejected") {
        throw Object.assign(
          new Error("Visit-only closure is only available after the customer rejects a quote."),
          { status: 400, code: "REJECTION_REQUIRED" },
        );
      }

      const nowIso = new Date().toISOString();
      const receiptNumber = `VO-${bookingId.slice(0, 8).toUpperCase()}`;
      const existingPayment = (booking.payment as Record<string, unknown> | undefined) || {};
      const nextPaymentStatus = paymentMethod === "ONLINE" ? "PAID" : "CASH_COLLECTED";

      let currentWalletBalancePaise = 0;
      const walletRef = technicianId ? db.doc(`partnerWallets/${technicianId}`) : null;
      if (walletRef) {
        const wSnap = await tx.get(walletRef);
        if (wSnap.exists) {
          currentWalletBalancePaise = Number((wSnap.data() || {}).balancePaise || 0);
        }
      }

      const visitPaise = Math.round(visitCharge * 100);
      const nextWalletBalancePaise =
        paymentMethod === "ONLINE" ? currentWalletBalancePaise + visitPaise : currentWalletBalancePaise;

      tx.update(bookingRef, {
        status: "Visit Only",
        lifecycleStatus: LIFECYCLE.VISIT_ONLY,
        visitOnlyClosure: {
          closedAt: nowIso,
          closedBy: caller.uid,
          visitCharge,
          partnerEarning: visitCharge,
          companyCommission: 0,
          paymentMethod,
          paymentStatus: nextPaymentStatus,
          rejectionRequestId: ear.id || null,
          notes: String(body.notes || "").trim(),
        },
        servicePrice: 0,
        amount: visitCharge,
        additionalServices: [],
        spareParts: [],
        visitingCharge: visitCharge,
        convenienceFee: 0,
        platformFee: 0,
        finalAmount: visitCharge,
        totalAmount: visitCharge,
        customerTotal: visitCharge,
        finalBookingAmount: visitCharge,
        quotedFinalAmount: visitCharge,
        companyCommission: 0,
        companyEarnings: 0,
        partnerEarning: visitCharge,
        technicianEarning: visitCharge,
        payment: {
          ...existingPayment,
          status: nextPaymentStatus,
          method: paymentMethod,
          amount: visitCharge,
          paidAt: FieldValue.serverTimestamp(),
          verifiedAt: FieldValue.serverTimestamp(),
        },
        paymentStatus: paymentMethod === "ONLINE" ? "paid" : "cash_collected",
        paymentMethod: paymentMethod === "ONLINE" ? "online" : "cash",
        paymentRequired: false,
        paymentReceipt: {
          receiptNumber,
          type: "VISIT_ONLY",
          amount: visitCharge,
          companyCommission: 0,
          partnerEarning: visitCharge,
          paymentMethod,
          issuedAt: nowIso,
        },
        economicsSnapshotAt: FieldValue.serverTimestamp(),
        completedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.set(eventRef, {
        type: "visit_only_closure",
        bookingId,
        partnerId: technicianId,
        amount: visitCharge,
        companyCommission: 0,
        partnerEarning: visitCharge,
        paymentMethod,
        processedAt: FieldValue.serverTimestamp(),
      });

      tx.set(db.doc(`walletLedger/${idempotencyKey}`), {
        transactionId: idempotencyKey,
        partnerId: technicianId,
        bookingId,
        bookingCode,
        serviceName,
        type: "VISIT_ONLY_EARNING",
        direction: "CREDIT",
        amountPaise: visitPaise,
        amountRupees: visitCharge,
        companyCommissionPaise: 0,
        companyCommissionRupees: 0,
        paymentMethod,
        description: `Visit-only charge (0% commission) · ${serviceName}`,
        openingBalancePaise: currentWalletBalancePaise,
        closingBalancePaise: nextWalletBalancePaise,
        createdAt: FieldValue.serverTimestamp(),
      });

      if (technicianId) {
        tx.set(
          db.doc(`technicians/${technicianId}/transactions/visit_only_${bookingId}`),
          {
            id: `visit_only_${bookingId}`,
            type: "visit_only_earning",
            bookingId,
            bookingCode,
            serviceName,
            amount: visitCharge,
            partnerEarning: visitCharge,
            companyCommission: 0,
            paymentMethod,
            status: "completed",
            createdAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );

        if (walletRef && paymentMethod === "ONLINE") {
          tx.set(
            walletRef,
            {
              partnerId: technicianId,
              balancePaise: nextWalletBalancePaise,
              totalEarnedPaise: FieldValue.increment(visitPaise),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
        }
      }
    });

    if (!alreadyClosed) {
      await sendBookingNotification({
        eventType: "completed",
        bookingId,
        customerId,
        technicianId,
        serviceName,
        bookingCode,
        audience: "both",
      }).catch(() => undefined);
    }

    return jsonWithCors(req, {
      ok: true,
      alreadyClosed,
      bookingId,
      status: "Visit Only",
      lifecycleStatus: LIFECYCLE.VISIT_ONLY,
      visitCharge,
      partnerEarning: visitCharge,
      companyCommission: 0,
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Failed to close booking as visit-only") },
      { status },
    );
  }
}
