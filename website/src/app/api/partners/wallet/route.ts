import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { istDateKey } from "@/lib/payments/partnerWallet";
import { financeFromBooking } from "@/lib/server/finance/fromBooking";

export const runtime = "nodejs";

const OPEN_PAYOUT_STATUSES = new Set(["PENDING", "APPROVED"]);

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

function toDateMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === "object" && value !== null && "toMillis" in value) {
    const fn = (value as { toMillis?: () => number }).toMillis;
    if (typeof fn === "function") return fn.call(value);
  }
  if (typeof value === "object" && value !== null && "seconds" in value) {
    return Number((value as { seconds?: number }).seconds || 0) * 1000;
  }
  if (typeof value === "string") {
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : 0;
  }
  return 0;
}

export async function GET(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const partnerId = String(caller.uid || "").trim();
    const { searchParams } = new URL(req.url);
    const limit = Math.min(100, Math.max(10, Number(searchParams.get("limit")) || 40));

    const db = getAdminDb();
    const today = istDateKey();
    const weekAgoMs = Date.now() - 7 * 86400_000;
    const monthPrefix = today.slice(0, 7); // YYYY-MM

    const [
      walletSnap,
      ledgerSnap,
      settlementSnap,
      pendingSettlementsSnap,
      payoutSnap,
      completedBookingsSnap,
      genSettingsSnap,
    ] = await Promise.all([
      db.doc(`partnerWallets/${partnerId}`).get(),
      db
        .collection("walletLedger")
        .where("partnerId", "==", partnerId)
        .orderBy("createdAt", "desc")
        .limit(limit + 1)
        .get()
        .catch(async () => {
          return db
            .collection("walletLedger")
            .where("partnerId", "==", partnerId)
            .limit(limit + 1)
            .get();
        }),
      db.doc(`cashSettlements/${partnerId}_${today}`).get(),
      db
        .collection("cashSettlements")
        .where("partnerId", "==", partnerId)
        .where("status", "==", "PENDING")
        .get()
        .catch(() => null),
      db.collection(`technicians/${partnerId}/payoutRequests`).get().catch(() => null),
      db
        .collection("bookings")
        .where("technicianId", "==", partnerId)
        .where("status", "==", "Completed")
        .get()
        .catch(() => null),
      db.doc("settings/general").get().catch(() => null),
    ]);

    const balancePaise = Math.round(Number(walletSnap.data()?.balancePaise) || 0);
    const ledgerDocs = ledgerSnap.docs.slice(0, limit);
    const hasMore = ledgerSnap.docs.length > limit;
    const ledger = ledgerDocs
      .map((d) => ({
        id: d.id,
        ...d.data(),
        amountRupees: Math.round(Number(d.data()?.amountPaise || 0)) / 100,
      }))
      .sort((a: any, b: any) => toDateMillis(b.createdAt) - toDateMillis(a.createdAt));

    let totalCashDuePaise = 0;
    pendingSettlementsSnap?.forEach((d) => {
      totalCashDuePaise += Math.max(0, Math.round(Number(d.data()?.amountOutstandingPaise) || 0));
    });
    const todaySettlement = settlementSnap.exists
      ? { id: settlementSnap.id, ...settlementSnap.data() }
      : null;

    let openPayoutPaise = 0;
    const payoutRequests = (payoutSnap?.docs || [])
      .map((d) => {
        const data = d.data() || {};
        const st = String(data.status || "PENDING").toUpperCase();
        const amtPaise = Math.round(Number(data.amountPaise ?? (Number(data.amount) || 0) * 100) || 0);
        if (OPEN_PAYOUT_STATUSES.has(st)) openPayoutPaise += amtPaise;
        return {
          id: d.id,
          amount: amtPaise / 100,
          amountPaise: amtPaise,
          status: st,
          walletBalancePaise: Number(data.walletBalancePaise || 0),
          createdAt: data.createdAt,
          processedAt: data.processedAt,
        };
      })
      .sort((a, b) => toDateMillis(b.createdAt) - toDateMillis(a.createdAt));

    const gen = (genSettingsSnap?.data() || {}) as Record<string, unknown>;
    let todayEarningsRupees = 0;
    let thisWeekEarningsRupees = 0;
    let thisMonthEarningsRupees = 0;
    let lifetimeEarningsRupees = 0;
    let mainServiceEarningsRupees = 0;
    let sparePartsEarningsRupees = 0;
    let commissionDeductedRupees = 0;
    let cashCollectedCount = 0;
    let onlinePaidCount = 0;
    let completedJobsCount = 0;

    completedBookingsSnap?.forEach((d) => {
      const b = (d.data() || {}) as Record<string, unknown>;
      completedJobsCount += 1;
      const fin = financeFromBooking({ booking: b, settingsGeneral: gen });
      const earn = Number(fin.technicianFinalEarning || 0);
      const svcEarn = Number(fin.technicianServiceEarning || 0);
      const spareEarn = Number(fin.technicianSpareEarning || 0) + Number(fin.technicianAddonEarning || 0);
      const comm =
        Number(fin.platformFeeAmount || 0) +
        Number(fin.addonFeeAmount || 0) +
        Number(fin.sparePartFeeAmount || 0);

      lifetimeEarningsRupees += earn;
      mainServiceEarningsRupees += svcEarn;
      sparePartsEarningsRupees += spareEarn;
      commissionDeductedRupees += comm;

      const payMethod = String(
        (b.payment as { method?: string; status?: string } | undefined)?.method ||
          b.paymentMethod ||
          b.paymentStatus ||
          "",
      ).toUpperCase();
      if (payMethod.includes("CASH")) cashCollectedCount += 1;
      else onlinePaidCount += 1;

      const completedMs =
        toDateMillis(b.completedAt) ||
        toDateMillis(b.economicsSnapshotAt) ||
        toDateMillis(b.updatedAt);
      if (completedMs > 0) {
        const key = istDateKey(new Date(completedMs));
        if (key === today) todayEarningsRupees += earn;
        if (completedMs >= weekAgoMs) thisWeekEarningsRupees += earn;
        if (key.startsWith(monthPrefix)) thisMonthEarningsRupees += earn;
      }
    });

    const withdrawablePaise = Math.max(0, balancePaise - openPayoutPaise);
    const companySettlementInfo = {
      companyName: String(gen.companyName || "Repair Series"),
      upiId: String(gen.globalUpiId || "").trim() || undefined,
      paymentQrUrl: String(gen.globalPaymentQr || "").trim() || undefined,
      bankName: String(gen.bankName || "").trim() || undefined,
      accountHolder: String(gen.accountHolderName || gen.companyName || "").trim() || undefined,
      accountNumber: String(gen.bankAccountNumber || "").trim() || undefined,
      ifscCode: String(gen.ifscCode || "").trim() || undefined,
    };

    return jsonWithCors(req, {
      ok: true,
      wallet: {
        partnerId,
        balancePaise,
        balanceRupees: balancePaise / 100,
        withdrawableRupees: withdrawablePaise / 100,
        currency: "INR",
      },
      ledger,
      hasMore,
      todaySettlement,
      totalCashDuePaise,
      payoutRequests,
      summary: {
        todayEarningsRupees: Math.round(todayEarningsRupees * 100) / 100,
        thisWeekEarningsRupees: Math.round(thisWeekEarningsRupees * 100) / 100,
        thisMonthEarningsRupees: Math.round(thisMonthEarningsRupees * 100) / 100,
        lifetimeEarningsRupees: Math.round(lifetimeEarningsRupees * 100) / 100,
        mainServiceEarningsRupees: Math.round(mainServiceEarningsRupees * 100) / 100,
        sparePartsEarningsRupees: Math.round(sparePartsEarningsRupees * 100) / 100,
        commissionDeductedRupees: Math.round(commissionDeductedRupees * 100) / 100,
        completedJobsCount,
        cashCollectedCount,
        onlinePaidCount,
      },
      companySettlementInfo,
    });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Wallet lookup failed") },
      { status },
    );
  }
}
