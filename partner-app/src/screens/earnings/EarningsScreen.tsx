import React, { useState } from "react";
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
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { Button } from "../../components/common/Button";
import { EmptyState } from "../../components/common/EmptyState";
import { Badge } from "../../components/common/Badge";
import { WalletLedgerEntry } from "../../types/wallet";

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

function formatEntryDate(val: WalletLedgerEntry["createdAt"]): string {
  if (!val) return "Recent";
  try {
    const ms =
      typeof val === "object" && "seconds" in val
        ? Number(val.seconds) * 1000
        : Date.parse(String(val));
    if (!Number.isFinite(ms)) return "Recent";
    return new Date(ms).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "Recent";
  }
}

export const EarningsScreen = ({ navigation }: any) => {
  const {
    wallet,
    todayEarnings,
    thisWeekEarnings,
    thisMonthEarnings,
    lifetimeEarnings,
    hasMoreLedger,
    loadMoreLedger,
    refreshWallet,
  } = useWallet();

  const [tab, setTab] = useState<"ledger" | "payouts">("ledger");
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

  const balance = wallet.balanceRupees || 0;
  const withdrawable = wallet.withdrawableRupees || 0;
  const pendingDues = wallet.totalCashDueRupees || wallet.todayCashDueRupees || 0;
  const summary = wallet.summary;

  return (
    <View style={styles.container}>
      <Header
        title="Earnings & Wallet"
        subtitle="Real-time ledger, commissions & settlements"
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
        {/* Wallet Hero Card */}
        <View style={styles.walletHeroCard}>
          <View style={styles.walletHeader}>
            <View>
              <Text style={styles.walletLabel}>NET WALLET BALANCE</Text>
              <Text style={styles.walletBalance}>₹{balance.toFixed(2)}</Text>
            </View>
            <View style={styles.walletIconCircle}>
              <Ionicons name="wallet" size={26} color="#FFFFFF" />
            </View>
          </View>

          <View style={styles.walletSplitRow}>
            <View style={styles.walletSplitItem}>
              <Text style={styles.walletSplitLabel}>Withdrawable</Text>
              <Text style={styles.walletSplitVal}>₹{withdrawable.toFixed(0)}</Text>
            </View>
            <View style={styles.walletSplitDivider} />
            <View style={styles.walletSplitItem}>
              <Text style={styles.walletSplitLabel}>Cash Commission Dues</Text>
              <Text
                style={[
                  styles.walletSplitVal,
                  pendingDues > 0 && { color: "#FDE047" },
                ]}
              >
                ₹{pendingDues.toFixed(0)}
              </Text>
            </View>
          </View>

          <View style={styles.walletActions}>
            <Button
              title="Withdraw Payout"
              onPress={() => navigation.navigate("RequestPayout")}
              variant="outline"
              size="sm"
              disabled={withdrawable <= 0}
              style={styles.withdrawBtn}
              textStyle={{ color: "#FFFFFF" }}
            />
            <Button
              title="Settle Cash Dues"
              onPress={() => navigation.navigate("CashSettlement")}
              variant="secondary"
              size="sm"
              style={styles.settleBtn}
            />
          </View>
        </View>

        {/* Period Earnings Grid */}
        <View style={styles.periodGrid}>
          {[
            { label: "Today", val: todayEarnings },
            { label: "7 Days", val: thisWeekEarnings },
            { label: "This Month", val: thisMonthEarnings },
            { label: "Lifetime", val: lifetimeEarnings },
          ].map((p) => (
            <View key={p.label} style={styles.periodCard}>
              <Text style={styles.periodLabel}>{p.label}</Text>
              <Text style={styles.periodVal}>₹{Math.round(p.val)}</Text>
            </View>
          ))}
        </View>

        {/* Category & Payment Method Breakdown */}
        <View style={styles.breakdownCard}>
          <Text style={styles.breakdownTitle}>Commission &amp; Earnings Split</Text>
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownKey}>Main Service Earnings</Text>
            <Text style={styles.breakdownVal}>
              ₹{Math.round(summary.mainServiceEarningsRupees)}
            </Text>
          </View>
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownKey}>Spare Parts &amp; Add-on Earnings</Text>
            <Text style={styles.breakdownVal}>
              ₹{Math.round(summary.sparePartsEarningsRupees)}
            </Text>
          </View>
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownKey}>Total Commission Deducted</Text>
            <Text style={[styles.breakdownVal, { color: COLORS.dangerDark }]}>
              -₹{Math.round(summary.commissionDeductedRupees)}
            </Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownKey}>Completed Jobs Breakdown</Text>
            <Text style={styles.breakdownVal}>
              {summary.onlinePaidCount} Online · {summary.cashCollectedCount} Cash
            </Text>
          </View>
        </View>

        {/* Ledger / Payouts Switch */}
        <View style={styles.tabRow}>
          <TouchableOpacity
            onPress={() => setTab("ledger")}
            style={[styles.tab, tab === "ledger" && styles.tabActive]}
          >
            <Text style={[styles.tabText, tab === "ledger" && styles.tabTextActive]}>
              Wallet Ledger ({wallet.ledger.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setTab("payouts")}
            style={[styles.tab, tab === "payouts" && styles.tabActive]}
          >
            <Text style={[styles.tabText, tab === "payouts" && styles.tabTextActive]}>
              Payout Requests ({wallet.payoutRequests.length})
            </Text>
          </TouchableOpacity>
        </View>

        {tab === "ledger" ? (
          wallet.ledger.length > 0 ? (
            <View style={styles.ledgerList}>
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
          )
        ) : wallet.payoutRequests.length > 0 ? (
          <View style={styles.ledgerList}>
            {wallet.payoutRequests.map((req) => (
              <View key={req.id} style={styles.ledgerItem}>
                <View style={[styles.ledgerIconCircle, { backgroundColor: COLORS.primaryLight }]}>
                  <Ionicons name="business-outline" size={16} color={COLORS.primaryDark} />
                </View>
                <View style={styles.ledgerTextWrapper}>
                  <Text style={styles.ledgerReason}>
                    Withdrawal #{req.id.slice(-6).toUpperCase()}
                  </Text>
                  <Text style={styles.ledgerSub}>{formatEntryDate(req.createdAt)}</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={styles.ledgerAmount}>₹{req.amount}</Text>
                  <Badge
                    label={req.status}
                    tone={
                      req.status === "PAID"
                        ? "success"
                        : req.status === "REJECTED"
                          ? "danger"
                          : "warning"
                    }
                    size="sm"
                    style={{ marginTop: 2 }}
                  />
                </View>
              </View>
            ))}
          </View>
        ) : (
          <EmptyState
            icon="cash-outline"
            title="No Payout Requests"
            subtitle="Withdraw your positive Partner Wallet balance to your verified KYC bank account."
          />
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scrollContent: { padding: SPACING.md, paddingBottom: SPACING.xxxl, gap: SPACING.md },
  walletHeroCard: {
    backgroundColor: COLORS.primaryDark,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    elevation: 5,
  },
  walletHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  walletLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    color: COLORS.primaryLight,
    fontWeight: "800",
    letterSpacing: 1,
  },
  walletBalance: { ...TYPOGRAPHY.h1, fontSize: 30, color: "#FFFFFF", marginTop: 2 },
  walletIconCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  walletSplitRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: RADIUS.lg,
    paddingVertical: SPACING.sm,
    marginTop: SPACING.md,
  },
  walletSplitItem: { flex: 1, alignItems: "center" },
  walletSplitDivider: { width: 1, height: 24, backgroundColor: "rgba(255,255,255,0.2)" },
  walletSplitLabel: { ...TYPOGRAPHY.small, fontSize: 10, color: COLORS.primaryLight },
  walletSplitVal: { ...TYPOGRAPHY.bodyBold, fontSize: 15, color: "#FFFFFF", marginTop: 2 },
  walletActions: { flexDirection: "row", gap: SPACING.sm, marginTop: SPACING.md },
  withdrawBtn: { flex: 1.1, borderColor: "#FFFFFF", borderWidth: 1.5 },
  settleBtn: { flex: 1 },
  periodGrid: { flexDirection: "row", gap: 6 },
  periodCard: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    paddingVertical: SPACING.sm,
    paddingHorizontal: 6,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  periodLabel: { ...TYPOGRAPHY.small, fontSize: 10, color: COLORS.textSecondary, fontWeight: "700" },
  periodVal: { ...TYPOGRAPHY.bodyBold, fontSize: 14, color: COLORS.text, marginTop: 2 },
  breakdownCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  breakdownTitle: { ...TYPOGRAPHY.bodyBold, color: COLORS.text, marginBottom: SPACING.sm },
  breakdownRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginVertical: 3,
  },
  breakdownKey: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary },
  breakdownVal: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.text },
  divider: { height: 1, backgroundColor: COLORS.borderLight, marginVertical: SPACING.xs },
  tabRow: {
    flexDirection: "row",
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.lg,
    padding: 3,
  },
  tab: { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: RADIUS.md },
  tabActive: { backgroundColor: COLORS.card, elevation: 1 },
  tabText: { ...TYPOGRAPHY.small, fontSize: 12, color: COLORS.textSecondary, fontWeight: "600" },
  tabTextActive: { color: COLORS.primaryDark, fontWeight: "700" },
  ledgerList: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: "hidden",
  },
  ledgerItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: SPACING.md,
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
  ledgerTextWrapper: { flex: 1, marginRight: SPACING.sm },
  ledgerReason: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.text },
  ledgerSub: { ...TYPOGRAPHY.small, fontSize: 11, color: COLORS.textSecondary, marginTop: 2 },
  ledgerAmount: { ...TYPOGRAPHY.bodyBold, fontSize: 14, color: COLORS.text },
  loadMoreBtn: { padding: SPACING.md, alignItems: "center" },
  loadMoreText: { ...TYPOGRAPHY.small, fontWeight: "700", color: COLORS.primary },
});
