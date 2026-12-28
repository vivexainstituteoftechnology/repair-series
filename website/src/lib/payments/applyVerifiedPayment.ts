import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { bookingPayableAmount } from "@/lib/payments/bookingAmount";
import {
  commitPartnerWalletPlan,
  readPartnerWalletPlan,
  resolvePartnerIdFromBooking,
} from "@/lib/payments/partnerWallet";

function money(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

export type ApplyPaymentInput = {
  bookingId: string;
  method: "ONLINE" | "CASH";
  amount: number;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  idempotencyKey: string;
};

/**
 * Idempotent payment confirmation inside a transaction.
 * Returns `{ applied: false }` when already paid or duplicate event.
 */
export async function applyVerifiedPayment(
  db: Firestore,
  input: ApplyPaymentInput,
): Promise<{ applied: boolean; bookingId: string }> {
  const bookingRef = db.doc(`bookings/${input.bookingId}`);
  const eventRef = db.doc(`paymentEvents/${input.idempotencyKey}`);

  const [genSnap, invSnap] = await Promise.all([
    db.doc("settings/general").get(),
    db.doc("settings/invoice").get(),
  ]);
  const settingsGeneral = (genSnap.data() || {}) as Record<string, unknown>;
  const settingsInvoice = (invSnap.data() || {}) as Record<string, unknown>;

  let applied = false;
  await db.runTransaction(async (tx) => {
    const eventSnap = await tx.get(eventRef);
    if (eventSnap.exists) {
      return;
    }

    const snap = await tx.get(bookingRef);
    if (!snap.exists) {
      throw Object.assign(new Error("Booking not found"), { status: 404 });
    }
    const data = snap.data() || {};
    const payment = (data.payment as Record<string, unknown> | undefined) || {};
    const current = String(payment.status ?? data.paymentStatus ?? "").toUpperCase();
    if (current === "PAID" || current === "CASH_COLLECTED") {
      tx.set(eventRef, {
        bookingId: input.bookingId,
        duplicate: true,
        processedAt: FieldValue.serverTimestamp(),
      });
      return;
    }

    const bookingStatusLower = String(data.status ?? "").toLowerCase();
    const isVisitOnly =
      bookingStatusLower === "visit only" ||
      bookingStatusLower === "visit_only" ||
      String(data.lifecycleStatus ?? "").toUpperCase() === "VISIT_ONLY";
    if (bookingStatusLower === "cancelled" || bookingStatusLower === "canceled") {
      throw Object.assign(new Error("Cannot record payment for a cancelled booking"), {
        status: 409,
        code: "BOOKING_CANCELLED",
      });
    }
    if (isVisitOnly && data.paymentRequired === false) {
      throw Object.assign(new Error("Visit-only booking is already settled"), {
        status: 409,
        code: "ALREADY_SETTLED",
      });
    }

    const expected = bookingPayableAmount(data);
    const paid = money(input.amount);
    if (expected > 0 && Math.abs(expected - paid) > 0.01) {
      throw Object.assign(new Error("Payment amount mismatch"), { status: 409, code: "AMOUNT_MISMATCH" });
    }

    const status = input.method === "CASH" ? "CASH_COLLECTED" : "PAID";
    const paymentPatch = {
      ...payment,
      status,
      method: input.method,
      amount: paid || expected,
      razorpayOrderId: input.razorpayOrderId ?? payment.razorpayOrderId ?? null,
      razorpayPaymentId: input.razorpayPaymentId ?? payment.razorpayPaymentId ?? null,
      paidAt: FieldValue.serverTimestamp(),
      verifiedAt: FieldValue.serverTimestamp(),
    };

    const mergedBooking = {
      ...data,
      payment: paymentPatch,
      paymentStatus: input.method === "CASH" ? "cash_collected" : "paid",
    };

    const partnerId = resolvePartnerIdFromBooking(data);
    let visitWalletBalanceBefore = 0;
    const visitWalletRef = isVisitOnly && partnerId ? db.doc(`partnerWallets/${partnerId}`) : null;
    if (visitWalletRef) {
      const vwSnap = await tx.get(visitWalletRef);
      visitWalletBalanceBefore = Math.round(Number(vwSnap.data()?.balancePaise) || 0);
    }

    const walletPlan =
      !isVisitOnly && partnerId
        ? await readPartnerWalletPlan(db, tx, {
            partnerId,
            bookingId: input.bookingId,
            method: input.method,
            paymentEventKey: input.idempotencyKey,
            booking: mergedBooking,
            settingsGeneral,
            settingsInvoice,
          })
        : null;

    const visitClosurePatch = isVisitOnly
      ? {
          visitOnlyClosure: {
            ...((data.visitOnlyClosure as Record<string, unknown> | undefined) || {}),
            paymentStatus: status,
            paymentMethod: input.method,
            paidAt: new Date().toISOString(),
          },
        }
      : {};

    tx.update(bookingRef, {
      payment: paymentPatch,
      ...visitClosurePatch,
      paymentStatus: input.method === "CASH" ? "cash_collected" : "paid",
      paymentRequired: false,
      paymentMethod: input.method === "CASH" ? "cash" : "online",
      paidAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(eventRef, {
      bookingId: input.bookingId,
      method: input.method,
      amount: paid || expected,
      razorpayPaymentId: input.razorpayPaymentId || null,
      processedAt: FieldValue.serverTimestamp(),
    });
    applied = true;

    if (isVisitOnly && partnerId && visitWalletRef && input.method === "ONLINE") {
      // 100% of verified ONLINE visit-only fee credited to partner (0% commission)
      const visitPaise = Math.round((paid || expected) * 100);
      if (visitPaise > 0) {
        tx.set(db.doc(`walletLedger/visit_only:${input.bookingId}`), {
          transactionId: `visit_only:${input.bookingId}`,
          partnerId,
          bookingId: input.bookingId,
          bookingCode: String(data.bookingCode || input.bookingId.slice(0, 8)),
          serviceName: String(data.serviceName || "Service"),
          type: "VISIT_ONLY_EARNING",
          direction: "CREDIT",
          balanceImpact: visitPaise,
          amountPaise: visitPaise,
          amountRupees: visitPaise / 100,
          companyCommissionPaise: 0,
          companyCommissionRupees: 0,
          paymentMethod: "ONLINE",
          razorpayPaymentId: input.razorpayPaymentId ?? null,
          description: `Visit-only charge (0% commission, verified online) · ${String(data.serviceName || "Service")}`,
          openingBalancePaise: visitWalletBalanceBefore,
          closingBalancePaise: visitWalletBalanceBefore + visitPaise,
          createdAt: FieldValue.serverTimestamp(),
        });
        tx.set(
          visitWalletRef,
          {
            partnerId,
            balancePaise: visitWalletBalanceBefore + visitPaise,
            totalEarnedPaise: FieldValue.increment(visitPaise),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }
    } else if (walletPlan) {
      commitPartnerWalletPlan(db, tx, walletPlan);
    }
  });

  return { applied, bookingId: input.bookingId };
}
