import {
  FieldValue,
  Timestamp,
  type DocumentReference,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";
import { financeFromBooking } from "@/lib/server/finance/fromBooking";
import { bookingPayableAmount } from "@/lib/payments/bookingAmount";

export type WalletLedgerType =
  | "PARTNER_EARNING"
  | "COMPANY_SHARE_DEBIT"
  | "PROMO_SHORTFALL_CREDIT"
  | "SETTLEMENT_CLEARING"
  | "APPROVED_ADJUSTMENT"
  | "REVERSAL";

export type WalletDirection = "CREDIT" | "DEBIT";

function rupeesToPaise(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 100);
}

export function resolvePartnerIdFromBooking(booking: Record<string, unknown>): string {
  return String(
    booking.technicianId ||
      booking.assignedTechnicianId ||
      booking.partnerId ||
      "",
  ).trim();
}

export function computePaymentWalletAmounts(
  booking: Record<string, unknown>,
  settings?: {
    settingsGeneral?: Record<string, unknown>;
    settingsInvoice?: Record<string, unknown>;
  },
): {
  partnerEarningPaise: number;
  companySharePaise: number;
  customerTotalPaise: number;
  serviceEarningPaise: number;
  spareEarningPaise: number;
  serviceCommissionPaise: number;
  spareCommissionPaise: number;
} {
  const finance = financeFromBooking({
    booking,
    settingsGeneral: settings?.settingsGeneral,
    settingsInvoice: settings?.settingsInvoice,
  });
  const partnerEarningPaise = rupeesToPaise(finance.technicianFinalEarning);
  const customerTotalPaise = rupeesToPaise(bookingPayableAmount(booking));
  // Positive = partner collected more than earned (owes company share).
  // Negative = customer paid less than partner earned due to promo/discount (company credits shortfall).
  const companySharePaise = customerTotalPaise - partnerEarningPaise;
  return {
    partnerEarningPaise,
    companySharePaise,
    customerTotalPaise,
    serviceEarningPaise: rupeesToPaise(finance.technicianServiceEarning),
    spareEarningPaise: rupeesToPaise(
      finance.technicianSpareEarning + finance.technicianAddonEarning,
    ),
    serviceCommissionPaise: rupeesToPaise(finance.platformFeeAmount),
    spareCommissionPaise: rupeesToPaise(
      finance.sparePartFeeAmount + finance.addonFeeAmount,
    ),
  };
}

function ledgerRef(db: Firestore, idempotencyKey: string) {
  return db.doc(`walletLedger/${idempotencyKey}`);
}

function walletSummaryRef(db: Firestore, partnerId: string) {
  return db.doc(`partnerWallets/${partnerId}`);
}

function applyBalanceDelta(currentPaise: number, direction: WalletDirection, amountPaise: number) {
  const amt = Math.max(0, Math.round(amountPaise));
  if (amt <= 0) return currentPaise;
  return direction === "CREDIT" ? currentPaise + amt : currentPaise - amt;
}

export type WalletPostInput = {
  partnerId: string;
  bookingId: string;
  method: "ONLINE" | "CASH";
  paymentEventKey: string;
  booking: Record<string, unknown>;
  settingsGeneral?: Record<string, unknown>;
  settingsInvoice?: Record<string, unknown>;
};

type PlannedEntry = {
  type: WalletLedgerType;
  direction: WalletDirection;
  amountPaise: number;
  sourceType: string;
  suffix: string;
};

function planWalletEntries(
  method: "ONLINE" | "CASH",
  partnerEarningPaise: number,
  companySharePaise: number,
): PlannedEntry[] {
  if (method === "ONLINE" && partnerEarningPaise > 0) {
    return [
      {
        type: "PARTNER_EARNING",
        direction: "CREDIT",
        amountPaise: partnerEarningPaise,
        sourceType: "ONLINE_PAYMENT",
        suffix: "earning",
      },
    ];
  }
  if (method === "CASH" && companySharePaise > 0) {
    return [
      {
        type: "COMPANY_SHARE_DEBIT",
        direction: "DEBIT",
        amountPaise: companySharePaise,
        sourceType: "CASH_COLLECTION",
        suffix: "company_share",
      },
    ];
  }
  if (method === "CASH" && companySharePaise < 0) {
    return [
      {
        type: "PROMO_SHORTFALL_CREDIT",
        direction: "CREDIT",
        amountPaise: Math.abs(companySharePaise),
        sourceType: "CASH_PROMO_SHORTFALL",
        suffix: "promo_shortfall",
      },
    ];
  }
  return [];
}

type LedgerWrite = {
  idempotencyKey: string;
  entry: PlannedEntry;
};

type SettlementWrite = {
  settlementId: string;
  settlementRef: DocumentReference;
  obligationRef: DocumentReference;
  settlementPayload: Record<string, unknown>;
  obligationPayload: Record<string, unknown>;
};

/** All Firestore reads for wallet + cash settlement (must run before any tx writes). */
export type PartnerWalletPlan = {
  partnerId: string;
  bookingId: string;
  bookingCode: string;
  serviceName: string;
  paymentEventKey: string;
  method: "ONLINE" | "CASH";
  summaryRef: DocumentReference;
  openingBalancePaise: number;
  ledgerWrites: LedgerWrite[];
  balancePaiseAfter: number;
  settlementWrite: SettlementWrite | null;
  breakdownMeta: {
    serviceEarningPaise: number;
    spareEarningPaise: number;
    serviceCommissionPaise: number;
    spareCommissionPaise: number;
  };
};

/**
 * Read wallet / settlement docs and build write plan. No writes.
 * Call before booking payment writes in the same transaction.
 */
export async function readPartnerWalletPlan(
  db: Firestore,
  tx: Transaction,
  input: WalletPostInput,
): Promise<PartnerWalletPlan | null> {
  const partnerId = String(input.partnerId || "").trim();
  if (!partnerId) return null;

  const {
    partnerEarningPaise,
    companySharePaise,
    customerTotalPaise,
    serviceEarningPaise,
    spareEarningPaise,
    serviceCommissionPaise,
    spareCommissionPaise,
  } = computePaymentWalletAmounts(input.booking, {
    settingsGeneral: input.settingsGeneral,
    settingsInvoice: input.settingsInvoice,
  });
  const planned = planWalletEntries(input.method, partnerEarningPaise, companySharePaise);

  const summaryRef = walletSummaryRef(db, partnerId);
  const summarySnap = await tx.get(summaryRef);
  const openingBalancePaise = (() => {
    let b = Number(summarySnap.data()?.balancePaise);
    if (!Number.isFinite(b)) b = 0;
    return Math.round(b);
  })();
  let balancePaise = openingBalancePaise;

  const ledgerWrites: LedgerWrite[] = [];
  if (planned.length) {
    const ledgerKeys = planned.map((e) => `wallet:${input.paymentEventKey}:${e.suffix}`);
    const ledgerSnaps = await Promise.all(ledgerKeys.map((k) => tx.get(ledgerRef(db, k))));
    for (let i = 0; i < planned.length; i += 1) {
      if (ledgerSnaps[i]?.exists) continue;
      const entry = planned[i]!;
      const idempotencyKey = ledgerKeys[i]!;
      ledgerWrites.push({ idempotencyKey, entry });
      balancePaise = applyBalanceDelta(balancePaise, entry.direction, entry.amountPaise);
    }
  }

  let settlementWrite: SettlementWrite | null = null;
  if (input.method === "CASH" && companySharePaise > 0) {
    const obligationEventRef = db.doc(`paymentEvents/cash_obligation:${input.paymentEventKey}`);
    const obligationSnap = await tx.get(obligationEventRef);
    if (!obligationSnap.exists) {
      const settlementDate = istDateKey();
      const settlementId = `${partnerId}_${settlementDate}`;
      const settlementRef = db.doc(`cashSettlements/${settlementId}`);
      const settlementSnap = await tx.get(settlementRef);
      const prev = settlementSnap.data() || {};
      const bookingIds = Array.isArray(prev.cashBookingIds) ? [...prev.cashBookingIds] : [];
      if (!bookingIds.includes(input.bookingId)) bookingIds.push(input.bookingId);

      const totalCash =
        Math.round(Number(prev.totalCashCollectedPaise) || 0) + customerTotalPaise;
      const companyDue =
        Math.round(Number(prev.companyShareDuePaise) || 0) + companySharePaise;
      const remitted = Math.round(Number(prev.amountRemittedPaise) || 0);
      const outstanding = Math.max(0, companyDue - remitted);

      settlementWrite = {
        settlementId,
        settlementRef,
        obligationRef: obligationEventRef,
        settlementPayload: {
          settlementId,
          partnerId,
          settlementDate,
          cashBookingIds: bookingIds,
          totalCashCollectedPaise: totalCash,
          companyShareDuePaise: companyDue,
          amountRemittedPaise: remitted,
          amountOutstandingPaise: outstanding,
          status: outstanding > 0 ? "PENDING" : "SETTLED",
          updatedAt: FieldValue.serverTimestamp(),
        },
        obligationPayload: {
          type: "cash_settlement_obligation",
          partnerId,
          bookingId: input.bookingId,
          settlementId,
          processedAt: FieldValue.serverTimestamp(),
        },
      };
    }
  }

  if (!ledgerWrites.length && !settlementWrite) return null;

  return {
    partnerId,
    bookingId: input.bookingId,
    bookingCode: String(input.booking.bookingCode || input.bookingId.slice(0, 8)).trim(),
    serviceName: String(input.booking.serviceName || "Service Booking").trim(),
    paymentEventKey: input.paymentEventKey,
    method: input.method,
    summaryRef,
    openingBalancePaise,
    ledgerWrites,
    balancePaiseAfter: balancePaise,
    settlementWrite,
    breakdownMeta: {
      serviceEarningPaise,
      spareEarningPaise,
      serviceCommissionPaise,
      spareCommissionPaise,
    },
  };
}

/** Apply a plan from {@link readPartnerWalletPlan} — writes only. */
export function commitPartnerWalletPlan(
  db: Firestore,
  tx: Transaction,
  plan: PartnerWalletPlan,
): { posted: boolean } {
  let posted = false;
  let running = plan.openingBalancePaise;
  const settlementDueAt = Timestamp.fromDate(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000));

  for (const { idempotencyKey, entry } of plan.ledgerWrites) {
    const opening = running;
    const signed =
      entry.direction === "CREDIT" ? entry.amountPaise : -entry.amountPaise;
    running = opening + signed;
    const label =
      entry.type === "PARTNER_EARNING"
        ? `Online Booking Earning · ${plan.serviceName}`
        : entry.type === "PROMO_SHORTFALL_CREDIT"
          ? `Promo Discount Reimbursement · ${plan.serviceName}`
          : `Cash Commission Deduction · ${plan.serviceName}`;
    tx.set(ledgerRef(db, idempotencyKey), {
      transactionId: idempotencyKey,
      partnerId: plan.partnerId,
      bookingId: plan.bookingId,
      bookingCode: plan.bookingCode,
      serviceName: plan.serviceName,
      label,
      type: entry.type,
      direction: entry.direction,
      amountPaise: entry.amountPaise,
      serviceEarningPaise: plan.breakdownMeta.serviceEarningPaise,
      spareEarningPaise: plan.breakdownMeta.spareEarningPaise,
      serviceCommissionPaise: plan.breakdownMeta.serviceCommissionPaise,
      spareCommissionPaise: plan.breakdownMeta.spareCommissionPaise,
      balanceImpact: signed,
      openingBalancePaise: opening,
      closingBalancePaise: running,
      currency: "INR",
      status: "POSTED",
      settlementStatus: entry.type === "PARTNER_EARNING" ? "PENDING" : "SETTLED",
      ...(entry.type === "PARTNER_EARNING" ? { settlementDueAt } : {}),
      paymentMethod: plan.method,
      sourceType: entry.sourceType,
      sourceId: plan.paymentEventKey,
      idempotencyKey,
      createdBy: "SYSTEM",
      createdAt: FieldValue.serverTimestamp(),
    });
    posted = true;
  }

  if (plan.ledgerWrites.length) {
    tx.set(
      plan.summaryRef,
      {
        partnerId: plan.partnerId,
        currency: "INR",
        balancePaise: plan.balancePaiseAfter,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  }

  if (plan.settlementWrite) {
    const sw = plan.settlementWrite;
    tx.set(sw.settlementRef, sw.settlementPayload, { merge: true });
    tx.set(sw.obligationRef, sw.obligationPayload);
    posted = true;
  }

  return { posted };
}

/**
 * Idempotent wallet updates inside a transaction (reads then writes in order).
 * Prefer {@link readPartnerWalletPlan} before other writes in the same transaction.
 */
export async function postPartnerWalletInTransaction(
  db: Firestore,
  tx: Transaction,
  input: WalletPostInput,
): Promise<{ posted: boolean }> {
  const plan = await readPartnerWalletPlan(db, tx, input);
  if (!plan) return { posted: false };
  return commitPartnerWalletPlan(db, tx, plan);
}

export function istDateKey(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}
