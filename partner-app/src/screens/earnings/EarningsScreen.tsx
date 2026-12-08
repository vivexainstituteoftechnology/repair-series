import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useWallet } from "../../context/WalletContext";
import { useBookings } from "../../context/BookingContext";
import { useLanguage } from "../../context/LanguageContext";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { TopBarActions } from "../../components/common/TopBarActions";
import { Button } from "../../components/common/Button";
import { EmptyState } from "../../components/common/EmptyState";
import { JobEarningEntry, MonthlyEarningBar, WalletLedgerEntry } from "../../types/wallet";
import { navigateToRoute } from "../../navigation/navigationRef";

function toMillis(raw: any): number {
  if (!raw) return 0;
  if (typeof raw === "object" && typeof raw.seconds === "number") return raw.seconds * 1000;
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? parsed : 0;
}

function labelForLedgerEntry(item: WalletLedgerEntry): string {
  if (item.label) return item.label;
  const t = String(item.type || "").toUpperCase();
  if (t === "PARTNER_EARNING") return "Online Booking Earning";
  if (t === "COMPANY_SHARE_DEBIT") return "Cash Commission Deduction";
  if (t === "SETTLEMENT_CLEARING") return "Settlement Payment";
  if (t === "APPROVED_ADJUSTMENT") return "Approved Adjustment";
  if (t === "REVERSAL") return "Reversal / Refund";
  return item.reason || "Wallet Transaction";
}

function formatEntryDate(msOrVal: number | WalletLedgerEntry["createdAt"]): string {
  const ms = typeof msOrVal === "number" ? msOrVal : toMillis(msOrVal);
  if (!ms) return "Recent";
  try {
    return new Date(ms).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "Recent";
  }
}

export interface BankTransferItem {
  id: string;
  title: string;
  dateLabel: string;
  amount: number;
  status: string;
  cashCollected: number;
  walletAdded: number;
  netJobValue: number;
  commissionDeducted: number;
}

export const EarningsScreen = ({ navigation }: any) => {
  const { t } = useLanguage();
  const {
    wallet,
    hasMoreLedger,
    loadMoreLedger,
    refreshWallet,
  } = useWallet();
  const { completedJobs } = useBookings();

  const [selectedMonthIdx, setSelectedMonthIdx] = useState(5);
  const [historyTab, setHistoryTab] = useState<"jobs" | "ledger">("jobs");
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshWallet();
    setRefreshing(false);
  };

  const handleLoadMore = async () => {
    setLoadingMore(true);
    await loadMoreLedger();
    setLoadingMore(false);
  };

  // Build 6-month bar graph series (from API or derived live from completedJobs)
  const monthlySeries: MonthlyEarningBar[] = useMemo(() => {
    if (Array.isArray(wallet.monthlySeries) && wallet.monthlySeries.length === 6) {
      return wallet.monthlySeries;
    }

    const now = new Date();
    const map = new Map<string, MonthlyEarningBar>();
    const order: MonthlyEarningBar[] = [];
    for (let offset = 5; offset >= 0; offset -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 15);
      const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = d.toLocaleDateString("en-US", { month: "short" });
      const entry = { monthKey, label, amountRupees: 0, jobsCount: 0 };
      map.set(monthKey, entry);
      order.push(entry);
    }

    for (const job of completedJobs) {
      const ms = toMillis(job.completedAt || job.updatedAt || job.createdAt);
      if (!ms) continue;
      const d = new Date(ms);
      const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const bucket = map.get(mk);
      if (bucket) {
        const earn =
          Number(
            job.financeSnapshot?.technicianFinalEarning ??
              job.partnerPayout ??
              job.technicianPayout,
          ) || Math.round(Number(job.amount || 0) * 0.7);
        bucket.amountRupees = Math.round(bucket.amountRupees + earn);
        bucket.jobsCount += 1;
      }
    }

    return order;
  }, [wallet.monthlySeries, completedJobs]);

  const activeBar = monthlySeries[selectedMonthIdx] || monthlySeries[monthlySeries.length - 1];
  const maxBarAmount = Math.max(
    1,
    ...monthlySeries.map((m) => Number(m.amountRupees) || 0),
  );

  // Job-level earning history (from API or fallback completedJobs)
  const jobHistory: JobEarningEntry[] = useMemo(() => {
    if (Array.isArray(wallet.jobEarnings) && wallet.jobEarnings.length > 0) {
      return wallet.jobEarnings;
    }
    return completedJobs.map((b) => {
      const earn =
        Number(
          b.financeSnapshot?.technicianFinalEarning ??
            b.partnerPayout ??
            b.technicianPayout,
        ) || Math.round(Number(b.amount || 0) * 0.7);
      return {
        bookingId: b.id,
        bookingCode: b.bookingCode || b.id.slice(-6).toUpperCase(),
        serviceName: b.serviceName || "Service",
        customerName: b.customerName || "Customer",
        completedAtMs: toMillis(b.completedAt || b.updatedAt || b.createdAt),
        customerTotalRupees: Number(b.quotedFinalAmount ?? b.customerTotal ?? b.amount ?? 0),
        partnerEarningRupees: earn,
        paymentMethod: String(b.paymentMethod || b.paymentStatus || "ONLINE").toUpperCase(),
      };
    });
  }, [wallet.jobEarnings, completedJobs]);

  const filteredJobsForSelectedMonth = useMemo(() => {
    if (!activeBar?.monthKey) return jobHistory;
    const match = jobHistory.filter((j) => {
      if (!j.completedAtMs) return selectedMonthIdx === monthlySeries.length - 1;
      const d = new Date(j.completedAtMs);
      const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      return mk === activeBar.monthKey;
    });
    return match.length > 0 ? match : jobHistory;
  }, [activeBar, jobHistory, monthlySeries.length, selectedMonthIdx]);

  // Build bank transfers from payout requests
  const bankTransfers: BankTransferItem[] = useMemo(() => {
    return (wallet.payoutRequests || []).map((req) => {
      const ms = toMillis(req.processedAt || req.createdAt);
      const dateLabel = ms
        ? new Date(ms).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
        : "Recent";
      const stUpper = String(req.status || "PENDING").toUpperCase();
      const friendlyStatus =
        stUpper === "PAID"
          ? "Success"
          : stUpper === "APPROVED"
            ? "In progress"
            : stUpper === "REJECTED"
              ? "Declined"
              : "Pending";
      return {
        id: req.id,
        title: `Payout #${req.id.slice(-6).toUpperCase()}`,
        dateLabel,
        amount: Number(req.amount || 0),
        status: friendlyStatus,
        cashCollected: 0,
        walletAdded: Number(req.amount || 0),
        netJobValue: Number(req.amount || 0),
        commissionDeducted: 0,
      };
    });
  }, [wallet.payoutRequests]);

  const balance = wallet.balanceRupees || 0;
  const withdrawable = wallet.withdrawableRupees || 0;
  const pendingDues = wallet.totalCashDueRupees || wallet.todayCashDueRupees || 0;
  const summary = wallet.summary;

  return (
    <View style={styles.container}>
      <Header
        title={t("earnings.title")}
        subtitle={t("earnings.subtitle")}
        rightAction={<TopBarActions showCalendar showAlerts />}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* 1. Monthly Earnings Bar Graph Card */}
        <View style={styles.chartCard}>
          <TouchableOpacity
            onPress={() => setHistoryTab("jobs")}
            activeOpacity={0.8}
            style={styles.chartHeader}
          >
            <View>
              <Text style={styles.chartHeroAmount}>
                ₹{Math.round(activeBar?.amountRupees || 0).toLocaleString("en-IN")}
              </Text>
              <Text style={styles.chartHeroSub}>
                {selectedMonthIdx === monthlySeries.length - 1
                  ? "This month's earnings"
                  : `${activeBar?.label || ""} earnings · ${activeBar?.jobsCount || 0} jobs`}
              </Text>
            </View>
            <View style={styles.chartChevronBtn}>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textSecondary} />
            </View>
          </TouchableOpacity>

          <View style={styles.barsRow}>
            {monthlySeries.map((bar, idx) => {
              const selected = idx === selectedMonthIdx;
              const ratio = maxBarAmount > 0 ? bar.amountRupees / maxBarAmount : 0;
              const barHeight = bar.amountRupees > 0 ? Math.max(14, Math.round(ratio * 84)) : 8;

              return (
                <TouchableOpacity
                  key={bar.monthKey}
                  onPress={() => setSelectedMonthIdx(idx)}
                  activeOpacity={0.75}
                  style={styles.barColumn}
                >
                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          height: barHeight,
                          backgroundColor: selected
                            ? COLORS.primary
                            : bar.amountRupees > 0
                              ? "#E08A4C99"
                              : COLORS.border,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    style={[
                      styles.barLabel,
                      selected && styles.barLabelSelected,
                    ]}
                  >
                    {bar.label}
                  </Text>
                  {selected ? <View style={styles.barSelectedDot} /> : <View style={{ height: 2 }} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 2. Compact Partner Wallet & Transfer Actions Card */}
        <View style={styles.walletCard}>
          <View style={styles.walletRow}>
            <View>
              <Text style={styles.walletCaption}>WALLET BALANCE</Text>
              <Text style={styles.walletAmt}>₹{balance.toFixed(0)}</Text>
            </View>
            <View style={styles.walletSplitPill}>
              <Text style={styles.walletSplitText}>
                Withdrawable: ₹{Math.round(withdrawable)}
              </Text>
            </View>
          </View>
          <View style={styles.walletActionRow}>
            <Button
              title={t("earnings.withdrawBank")}
              onPress={() => navigateToRoute("RequestPayout", undefined, navigation)}
              variant="primary"
              size="sm"
              disabled={withdrawable <= 0}
              style={{ flex: 1 }}
            />
            <Button
              title={t("earnings.settleCash")}
              onPress={() => navigateToRoute("CashSettlement", undefined, navigation)}
              variant="outline"
              size="sm"
              style={{ flex: 1 }}
            />
          </View>
        </View>

        {/* 3. Bank Transfers Horizontal Cards */}
        <View style={styles.sectionBlock}>
          <TouchableOpacity
            onPress={() =>
              navigateToRoute("BankTransfers", { transfers: bankTransfers }, navigation)
            }
            style={styles.sectionHeaderRow}
            activeOpacity={0.75}
          >
            <Text style={styles.sectionTitle}>{t("earnings.bankTransfers")}</Text>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textSecondary} />
          </TouchableOpacity>

          {bankTransfers.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.transferScroll}
            >
              {bankTransfers.slice(0, 6).map((tr) => (
                <TouchableOpacity
                  key={tr.id}
                  onPress={() =>
                    navigateToRoute("BankTransferDetail", { transfer: tr }, navigation)
                  }
                  activeOpacity={0.8}
                  style={styles.transferCard}
                >
                  <Text style={styles.transferAmount}>₹{tr.amount.toFixed(2)}</Text>
                  <Text style={styles.transferDate}>{tr.dateLabel}</Text>
                  <Text
                    style={[
                      styles.transferStatus,
                      tr.status === "Success"
                        ? { color: COLORS.successDark }
                        : tr.status === "Declined"
                          ? { color: COLORS.dangerDark }
                          : { color: COLORS.warningDark },
                    ]}
                  >
                    {tr.status}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : (
            <TouchableOpacity
              onPress={() => navigateToRoute("RequestPayout", undefined, navigation)}
              style={styles.emptyTransferBox}
              activeOpacity={0.75}
            >
              <Ionicons name="business-outline" size={20} color={COLORS.primary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.emptyTransferTitle}>No bank transfers yet</Text>
                <Text style={styles.emptyTransferSub}>
                  Tap Withdraw to Bank once your withdrawable earnings cross ₹1.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        {/* 4. Deductions & Commission Split Row */}
        <TouchableOpacity
          onPress={() => navigateToRoute("CashSettlement", undefined, navigation)}
          style={styles.deductionRow}
          activeOpacity={0.78}
        >
          <View style={styles.deductionIconCircle}>
            <Ionicons name="receipt-outline" size={18} color={COLORS.primaryDark} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.deductionTitle}>PENDING DEDUCTIONS</Text>
            <Text style={styles.deductionAmount}>₹{Math.round(pendingDues)}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.textSecondary} />
        </TouchableOpacity>

        {/* 5. History of Earnings (Job-level & Ledger) */}
        <View style={styles.historySection}>
          <View style={styles.tabRow}>
            <TouchableOpacity
              onPress={() => setHistoryTab("jobs")}
              style={[styles.tab, historyTab === "jobs" && styles.tabActive]}
            >
              <Text style={[styles.tabText, historyTab === "jobs" && styles.tabTextActive]}>
                History of Earning ({filteredJobsForSelectedMonth.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setHistoryTab("ledger")}
              style={[styles.tab, historyTab === "ledger" && styles.tabActive]}
            >
              <Text style={[styles.tabText, historyTab === "ledger" && styles.tabTextActive]}>
                Wallet Ledger ({wallet.ledger.length})
              </Text>
            </TouchableOpacity>
          </View>

          {historyTab === "jobs" ? (
            filteredJobsForSelectedMonth.length > 0 ? (
              <View style={styles.listCard}>
                <View style={styles.netValueHeader}>
                  <Text style={styles.netValueTotal}>
                    ₹
                    {Math.round(
                      filteredJobsForSelectedMonth.reduce(
                        (s, item) => s + Number(item.partnerEarningRupees || 0),
                        0,
                      ),
                    ).toLocaleString("en-IN")}
                  </Text>
                  <Text style={styles.netValueSub}>
                    Net Earning Value across {filteredJobsForSelectedMonth.length} job
                    {filteredJobsForSelectedMonth.length === 1 ? "" : "s"} ·{" "}
                    {summary.onlinePaidCount} Online / {summary.cashCollectedCount} Cash
                  </Text>
                </View>

                {filteredJobsForSelectedMonth.map((item) => (
                  <TouchableOpacity
                    key={item.bookingId}
                    onPress={() =>
                      navigateToRoute("JobDetail", { bookingId: item.bookingId }, navigation)
                    }
                    activeOpacity={0.75}
                    style={styles.jobEarningRow}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.jobDateMeta}>
                        {formatEntryDate(item.completedAtMs)} · #{item.bookingCode}
                      </Text>
                      <Text style={styles.jobServiceTitle} numberOfLines={1}>
                        {item.serviceName}
                      </Text>
                      <Text style={styles.jobCustomerMeta} numberOfLines={1}>
                        {item.customerName}
                      </Text>
                    </View>
                    <Text style={styles.jobEarningAmt}>
                      ₹{Math.round(item.partnerEarningRupees)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <EmptyState
                icon="cash-outline"
                title="No Completed Jobs Yet"
                subtitle="Your job-by-job earnings breakdown will appear here as you complete bookings."
              />
            )
          ) : wallet.ledger.length > 0 ? (
            <View style={styles.listCard}>
              {wallet.ledger.map((item) => {
                const isCredit =
                  item.direction === "CREDIT" ||
                  item.type === "PARTNER_EARNING" ||
                  item.type === "SETTLEMENT_CLEARING" ||
                  String(item.type).toLowerCase() === "credit";
                const rupees =
                  Number(item.amountRupees) ||
                  Math.abs(Number(item.amountPaise || 0)) / 100;
                const closingRupees =
                  item.closingBalancePaise != null
                    ? Number(item.closingBalancePaise) / 100
                    : null;

                return (
                  <View key={item.id} style={styles.ledgerItem}>
                    <View
                      style={[
                        styles.ledgerIconCircle,
                        {
                          backgroundColor: isCredit
                            ? COLORS.successLight
                            : COLORS.dangerLight,
                        },
                      ]}
                    >
                      <Ionicons
                        name={isCredit ? "arrow-down" : "arrow-up"}
                        size={16}
                        color={isCredit ? COLORS.successDark : COLORS.dangerDark}
                      />
                    </View>
                    <View style={styles.ledgerTextWrapper}>
                      <Text style={styles.ledgerReason} numberOfLines={1}>
                        {labelForLedgerEntry(item)}
                      </Text>
                      <Text style={styles.ledgerSub}>
                        {item.bookingCode ? `#${item.bookingCode} · ` : ""}
                        {formatEntryDate(item.createdAt)}
                        {closingRupees != null ? ` · Bal: ₹${closingRupees.toFixed(0)}` : ""}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.ledgerAmount,
                        { color: isCredit ? COLORS.successDark : COLORS.dangerDark },
                      ]}
                    >
                      {isCredit ? "+" : "-"}₹{rupees.toFixed(2)}
                    </Text>
                  </View>
                );
              })}

              {hasMoreLedger ? (
                <TouchableOpacity
                  onPress={handleLoadMore}
                  disabled={loadingMore}
                  style={styles.loadMoreBtn}
                >
                  <Text style={styles.loadMoreText}>
                    {loadingMore ? "Loading older transactions..." : "Load More Transactions"}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : (
            <EmptyState
              icon="receipt-outline"
              title="No Ledger Transactions Yet"
              subtitle="Completed online earnings and cash commission deductions will appear here."
            />
          )}
        </View>
      </ScrollView>

      {/* Floating Help Pill */}
      <TouchableOpacity
        onPress={() => navigateToRoute("PartnerSupport", undefined, navigation)}
        style={styles.helpFloatingBtn}
        activeOpacity={0.85}
      >
        <Ionicons name="help-circle" size={16} color="#FFFFFF" />
        <Text style={styles.helpFloatingText}>{t("common.help")}</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scrollContent: { padding: SPACING.md, paddingBottom: 96, gap: SPACING.md },
  chartCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chartHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: SPACING.lg,
  },
  chartHeroAmount: {
    ...TYPOGRAPHY.h1,
    fontSize: 28,
    fontWeight: "800",
    color: COLORS.text,
  },
  chartHeroSub: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  chartChevronBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.backgroundSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  barsRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 8,
    paddingTop: SPACING.sm,
  },
  barColumn: {
    flex: 1,
    alignItems: "center",
  },
  barTrack: {
    width: "100%",
    height: 92,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.background,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  barFill: {
    width: "100%",
    borderRadius: RADIUS.sm,
  },
  barLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 6,
    fontWeight: "600",
  },
  barLabelSelected: {
    color: COLORS.text,
    fontWeight: "800",
  },
  barSelectedDot: {
    width: 24,
    height: 2,
    borderRadius: 1,
    backgroundColor: COLORS.primary,
    marginTop: 3,
  },
  walletCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  walletRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: SPACING.sm,
  },
  walletCaption: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: COLORS.textSecondary,
  },
  walletAmt: {
    ...TYPOGRAPHY.h2,
    fontSize: 22,
    color: COLORS.text,
    marginTop: 2,
  },
  walletSplitPill: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  walletSplitText: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.primaryDark,
  },
  walletActionRow: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
  sectionBlock: {
    gap: SPACING.xs,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 2,
  },
  sectionTitle: {
    ...TYPOGRAPHY.h3,
    fontSize: 16,
    color: COLORS.text,
  },
  transferScroll: {
    gap: SPACING.sm,
    paddingVertical: 4,
  },
  transferCard: {
    width: 168,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  transferAmount: {
    ...TYPOGRAPHY.h3,
    fontSize: 17,
    color: COLORS.text,
    fontWeight: "800",
  },
  transferDate: {
    ...TYPOGRAPHY.small,
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  transferStatus: {
    ...TYPOGRAPHY.small,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 10,
  },
  emptyTransferBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyTransferTitle: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.text },
  emptyTransferSub: { ...TYPOGRAPHY.small, color: COLORS.textSecondary, marginTop: 2 },
  deductionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  deductionIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  deductionTitle: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.7,
    color: COLORS.textSecondary,
  },
  deductionAmount: {
    ...TYPOGRAPHY.h3,
    fontSize: 16,
    color: COLORS.text,
    marginTop: 2,
  },
  historySection: { gap: SPACING.sm },
  tabRow: {
    flexDirection: "row",
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.lg,
    padding: 4,
  },
  tab: {
    flex: 1,
    paddingVertical: SPACING.sm,
    alignItems: "center",
    borderRadius: RADIUS.md,
  },
  tabActive: {
    backgroundColor: COLORS.card,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  tabText: { ...TYPOGRAPHY.small, fontWeight: "600", color: COLORS.textSecondary },
  tabTextActive: { color: COLORS.primaryDark, fontWeight: "700" },
  listCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  netValueHeader: {
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    marginBottom: SPACING.xs,
  },
  netValueTotal: { ...TYPOGRAPHY.h2, fontSize: 22, color: COLORS.text },
  netValueSub: { ...TYPOGRAPHY.small, color: COLORS.textSecondary, marginTop: 2 },
  jobEarningRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    gap: 10,
  },
  jobDateMeta: { ...TYPOGRAPHY.small, fontSize: 11, color: COLORS.textSecondary },
  jobServiceTitle: { ...TYPOGRAPHY.bodyBold, fontSize: 14, color: COLORS.text, marginTop: 1 },
  jobCustomerMeta: { ...TYPOGRAPHY.small, color: COLORS.textSecondary, marginTop: 1 },
  jobEarningAmt: { ...TYPOGRAPHY.bodyBold, fontSize: 15, color: COLORS.successDark },
  ledgerItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  ledgerIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginRight: SPACING.sm,
  },
  ledgerTextWrapper: { flex: 1 },
  ledgerReason: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.text },
  ledgerSub: { ...TYPOGRAPHY.small, fontSize: 11, color: COLORS.textSecondary, marginTop: 1 },
  ledgerAmount: { ...TYPOGRAPHY.bodyBold, fontSize: 14, marginLeft: SPACING.sm },
  loadMoreBtn: {
    alignItems: "center",
    paddingVertical: SPACING.md,
  },
  loadMoreText: { ...TYPOGRAPHY.small, fontWeight: "700", color: COLORS.primary },
  helpFloatingBtn: {
    position: "absolute",
    right: SPACING.md,
    bottom: SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: COLORS.darkCard,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADIUS.full,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
  },
  helpFloatingText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});
