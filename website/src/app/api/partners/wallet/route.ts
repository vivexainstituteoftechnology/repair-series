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
    const rawMonth = String(searchParams.get("month") || "").trim();
    const requestedMonth = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : null;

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
        .where("status", "in", ["Completed", "Visit Only"])
        .get()
        .catch(async () =>
          db
            .collection("bookings")
            .where("technicianId", "==", partnerId)
            .where("status", "==", "Completed")
            .get()
            .catch(() => null),
        ),
      db.doc("settings/general").get().catch(() => null),
    ]);

    const balancePaise = Math.round(Number(walletSnap.data()?.balancePaise) || 0);
    const ledgerDocs = ledgerSnap.docs.slice(0, limit);
    const hasMore = ledgerSnap.docs.length > limit;
    const ledger = ledgerDocs
      .map((d): { id: string; amountRupees: number; createdAt?: unknown; [key: string]: unknown } => ({
        id: d.id,
        ...d.data(),
        amountRupees: Math.round(Number(d.data()?.amountPaise || 0)) / 100,
      }))
      .sort((a, b) => toDateMillis(b.createdAt) - toDateMillis(a.createdAt));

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

    // Initialize trailing 6-month buckets in IST for earnings bar graph
    const monthBuckets = new Map<
      string,
      { monthKey: string; label: string; amountRupees: number; jobsCount: number }
    >();
    const baseNow = new Date();
    for (let offset = 5; offset >= 0; offset -= 1) {
      const d = new Date(Date.UTC(baseNow.getUTCFullYear(), baseNow.getUTCMonth() - offset, 15));
      const key = istDateKey(d).slice(0, 7);
      const label = d.toLocaleDateString("en-US", { month: "short", timeZone: "Asia/Kolkata" });
      monthBuckets.set(key, { monthKey: key, label, amountRupees: 0, jobsCount: 0 });
    }

    const jobEarnings: Array<{
      bookingId: string;
      bookingCode: string;
      serviceName: string;
      variationName?: string;
      customerName: string;
      completedAtMs: number;
      dateKey: string;
      customerTotalRupees: number;
      partnerEarningRupees: number;
      paymentMethod: string;
      paymentMode: "CASH" | "ONLINE" | "VISIT_ONLY";
    }> = [];

    const dayGroupsMap = new Map<
      string,
      {
        dateKey: string;
        totalEarningsRupees: number;
        jobsCount: number;
        bookings: typeof jobEarnings;
      }
    >();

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

      const statusLower = String(b.status || "").toLowerCase().trim();
      const lifecycleUpper = String(b.lifecycleStatus || "").toUpperCase().trim();
      const isVisitOnly =
        statusLower === "visit only" ||
        statusLower === "visitonly" ||
        lifecycleUpper === "VISIT_ONLY";

      const payMethod = String(
        (b.payment as { method?: string; status?: string } | undefined)?.method ||
          b.paymentMethod ||
          b.paymentStatus ||
          "",
      ).toUpperCase();
      const paymentMode: "CASH" | "ONLINE" | "VISIT_ONLY" = isVisitOnly
        ? "VISIT_ONLY"
        : payMethod.includes("CASH")
          ? "CASH"
          : "ONLINE";
      if (payMethod.includes("CASH")) cashCollectedCount += 1;
      else onlinePaidCount += 1;

      const completedMs =
        toDateMillis(b.completedAt) ||
        toDateMillis(b.economicsSnapshotAt) ||
        toDateMillis(b.updatedAt) ||
        toDateMillis(b.createdAt);
      const dateKey = completedMs > 0 ? istDateKey(new Date(completedMs)) : "";
      if (completedMs > 0) {
        if (dateKey === today) todayEarningsRupees += earn;
        if (completedMs >= weekAgoMs) thisWeekEarningsRupees += earn;
        if (dateKey.startsWith(monthPrefix)) thisMonthEarningsRupees += earn;
        const mKey = dateKey.slice(0, 7);
        const bucket = monthBuckets.get(mKey);
        if (bucket) {
          bucket.amountRupees = Math.round((bucket.amountRupees + earn) * 100) / 100;
          bucket.jobsCount += 1;
        }
      }

      const customerBill = Number(
        (b.payment as { amount?: number } | undefined)?.amount ??
          b.quotedFinalAmount ??
          b.customerTotal ??
          b.finalBookingAmount ??
          b.amount ??
          0,
      );
      const variationName = String(
        b.variationName || b.serviceVariationTitle || "",
      ).trim();

      const entry = {
        bookingId: d.id,
        bookingCode: String(b.bookingCode || d.id.slice(-6).toUpperCase()),
        serviceName: String(b.serviceName || "Service"),
        ...(variationName ? { variationName } : {}),
        customerName: String(b.customerName || "Customer"),
        completedAtMs: completedMs,
        dateKey,
        customerTotalRupees: Math.round(customerBill * 100) / 100,
        partnerEarningRupees: Math.round(earn * 100) / 100,
        paymentMethod: paymentMode === "CASH" ? "CASH" : "ONLINE",
        paymentMode,
      };
      jobEarnings.push(entry);

      if (requestedMonth && dateKey && dateKey.startsWith(requestedMonth)) {
        const group = dayGroupsMap.get(dateKey) || {
          dateKey,
          totalEarningsRupees: 0,
          jobsCount: 0,
          bookings: [],
        };
        group.totalEarningsRupees =
          Math.round((group.totalEarningsRupees + entry.partnerEarningRupees) * 100) / 100;
        group.jobsCount += 1;
        group.bookings.push(entry);
        dayGroupsMap.set(dateKey, group);
      }
    });

    jobEarnings.sort((a, b) => b.completedAtMs - a.completedAtMs);
    const monthlySeries = Array.from(monthBuckets.values());

    const monthDetail = requestedMonth
      ? (() => {
          const days = Array.from(dayGroupsMap.values())
            .map((g) => ({
              ...g,
              bookings: g.bookings.sort((a, b) => b.completedAtMs - a.completedAtMs),
            }))
            .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
          const totalEarningsRupees =
            Math.round(days.reduce((sum, d) => sum + d.totalEarningsRupees, 0) * 100) / 100;
          const totalJobs = days.reduce((sum, d) => sum + d.jobsCount, 0);
          return {
            monthKey: requestedMonth,
            totalEarningsRupees,
            totalJobs,
            days,
          };
        })()
      : null;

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
      monthlySeries,
      ...(monthDetail ? { monthDetail } : {}),
      jobEarnings: jobEarnings.slice(0, 80),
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
