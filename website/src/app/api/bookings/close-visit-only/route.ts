import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller, requirePartnerBookingAccess } from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { sendBookingNotification } from "@/lib/notifications/send";
import { releaseBookingBusySlotsTransactional } from "@/lib/server/assignment/busySlots";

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
    let releaseDateStr = "";
    let releaseSlotIndices: number[] = [];
    let resolvedPaymentStatus = "PAYMENT_PENDING";
    let paymentRequiredOut = false;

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
      releaseDateStr = String(booking.scheduledSlotDate || booking.scheduleDateKey || booking.date || "").trim();
      releaseSlotIndices = Array.isArray(booking.reservedSlotIndices)
        ? (booking.reservedSlotIndices as unknown[]).map(Number).filter((n) => Number.isFinite(n) && n >= 1)
        : booking.scheduledSlotIndex != null && Number.isFinite(Number(booking.scheduledSlotIndex))
          ? [Number(booking.scheduledSlotIndex)]
          : [];

      const curStatus = String(booking.status || "").toLowerCase();
      const curLifecycle = String(booking.lifecycleStatus || "").toUpperCase();
      if (eventSnap.exists || curLifecycle === LIFECYCLE.VISIT_ONLY || curStatus === "visit only") {
        alreadyClosed = true;
        resolvedPaymentStatus = String((booking.payment as { status?: string } | undefined)?.status || "PAYMENT_PENDING");
        paymentRequiredOut = Boolean(booking.paymentRequired);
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
      const existingPayStatus = String(existingPayment.status ?? booking.paymentStatus ?? "").toUpperCase();
      const wasPrepaid = existingPayStatus === "PAID";
      const prepaidAmount = wasPrepaid ? Number(existingPayment.amount ?? booking.paidAmount ?? booking.totalAmount ?? 0) : 0;

      // Never mark unverified ONLINE visit-only as PAID or credit partner wallet prematurely!
      // Wallet credit for ONLINE happens strictly inside applyVerifiedPayment after Razorpay confirmation.
      const isCashCollected = paymentMethod === "CASH";
      const nextPaymentStatus = wasPrepaid
        ? "PAID"
        : isCashCollected
          ? "CASH_COLLECTED"
          : "PAYMENT_PENDING";
      resolvedPaymentStatus = nextPaymentStatus;
      paymentRequiredOut = !wasPrepaid && !isCashCollected;

      let currentWalletBalancePaise = 0;
      const walletRef = technicianId ? db.doc(`partnerWallets/${technicianId}`) : null;
      if (walletRef) {
        const wSnap = await tx.get(walletRef);
        if (wSnap.exists) {
          currentWalletBalancePaise = Number((wSnap.data() || {}).balancePaise || 0);
        }
      }

      const visitPaise = Math.round(visitCharge * 100);
      const refundDueAmount = wasPrepaid ? Math.max(0, Math.round((prepaidAmount - visitCharge) * 100) / 100) : 0;

      tx.update(bookingRef, {
        status: "Visit Only",
        lifecycleStatus: LIFECYCLE.VISIT_ONLY,
        visitOnlyClosure: {
          closedAt: nowIso,
          closedBy: caller.uid,
          visitCharge,
          partnerEarning: visitCharge,
          companyCommission: 0,
          paymentMethod: wasPrepaid ? "PREPAID" : paymentMethod,
          paymentStatus: nextPaymentStatus,
          rejectionRequestId: ear.id || null,
          notes: String(body.notes || "").trim(),
          ...(wasPrepaid
            ? {
                prepaidAmount,
                prepaidOrderId: existingPayment.razorpayOrderId || null,
                prepaidPaymentId: existingPayment.razorpayPaymentId || null,
                refundReviewRequired: refundDueAmount > 0,
                refundDueAmount,
              }
            : {}),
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
        payment: wasPrepaid
          ? {
              ...existingPayment,
              status: "PAID",
              refundReviewRequired: refundDueAmount > 0,
              refundDueAmount,
              visitChargeApplied: visitCharge,
            }
          : isCashCollected
            ? {
                ...existingPayment,
                status: "CASH_COLLECTED",
                method: "CASH",
                amount: visitCharge,
                paidAt: FieldValue.serverTimestamp(),
                verifiedAt: FieldValue.serverTimestamp(),
              }
            : {
                ...existingPayment,
                status: "PAYMENT_PENDING",
                method: "ONLINE",
                amount: visitCharge,
                razorpayOrderId: null,
                razorpayPaymentId: null,
              },
        paymentStatus: wasPrepaid ? "paid" : isCashCollected ? "cash_collected" : "pending",
        paymentMethod: wasPrepaid ? "online" : isCashCollected ? "cash" : "online",
        paymentRequired: paymentRequiredOut,
        ...(wasPrepaid ? { refundReviewRequired: refundDueAmount > 0, refundDueAmount } : {}),
        paymentReceipt: {
          receiptNumber,
          type: "VISIT_ONLY",
          amount: visitCharge,
          companyCommission: 0,
          partnerEarning: visitCharge,
          paymentMethod: wasPrepaid ? "PREPAID" : paymentMethod,
          paymentStatus: nextPaymentStatus,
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
        paymentMethod: wasPrepaid ? "PREPAID" : paymentMethod,
        paymentStatus: nextPaymentStatus,
        processedAt: FieldValue.serverTimestamp(),
      });

      // Only record cash retained ledger entry (0 balance delta) or prepaid credit right now.
      // Unverified ONLINE visit-only is credited strictly inside applyVerifiedPayment upon Razorpay capture!
      if (isCashCollected && !wasPrepaid) {
        tx.set(db.doc(`walletLedger/${idempotencyKey}`), {
          transactionId: idempotencyKey,
          partnerId: technicianId,
          bookingId,
          bookingCode,
          serviceName,
          type: "VISIT_ONLY_CASH_RETAINED",
          direction: "NEUTRAL",
          balanceImpact: 0,
          amountPaise: visitPaise,
          amountRupees: visitCharge,
          companyCommissionPaise: 0,
          companyCommissionRupees: 0,
          paymentMethod: "CASH",
          description: `Visit-only charge collected in cash (0% commission, retained by partner) · ${serviceName}`,
          openingBalancePaise: currentWalletBalancePaise,
          closingBalancePaise: currentWalletBalancePaise,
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
              paymentMethod: "CASH",
              status: "completed",
              createdAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
        }
      } else if (wasPrepaid && technicianId && walletRef) {
        tx.set(db.doc(`walletLedger/${idempotencyKey}`), {
          transactionId: idempotencyKey,
          partnerId: technicianId,
          bookingId,
          bookingCode,
          serviceName,
          type: "VISIT_ONLY_EARNING",
          direction: "CREDIT",
          balanceImpact: visitPaise,
          amountPaise: visitPaise,
          amountRupees: visitCharge,
          companyCommissionPaise: 0,
          companyCommissionRupees: 0,
          paymentMethod: "PREPAID",
          description: `Visit-only charge from prepaid booking (0% commission) · ${serviceName}`,
          openingBalancePaise: currentWalletBalancePaise,
          closingBalancePaise: currentWalletBalancePaise + visitPaise,
          createdAt: FieldValue.serverTimestamp(),
        });
        tx.set(
          walletRef,
          {
            partnerId: technicianId,
            balancePaise: currentWalletBalancePaise + visitPaise,
            totalEarnedPaise: FieldValue.increment(visitPaise),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }
    });

    if (!alreadyClosed) {
      if (technicianId) {
        await releaseBookingBusySlotsTransactional(db, {
          technicianId,
          bookingId,
          dateStr: releaseDateStr,
          slotIndices: releaseSlotIndices,
        }).catch(() => undefined);
      }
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
      paymentStatus: resolvedPaymentStatus,
      paymentRequired: paymentRequiredOut,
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
