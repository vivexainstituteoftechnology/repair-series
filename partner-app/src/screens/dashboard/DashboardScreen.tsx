import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "../../context/AuthContext";
import { useBookings } from "../../context/BookingContext";
import { useWallet } from "../../context/WalletContext";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { AvailabilityToggle } from "../../components/dashboard/AvailabilityToggle";
import { IncomingRequestBanner } from "../../components/dashboard/IncomingRequestBanner";
import { BookingCard } from "../../components/booking/BookingCard";

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

function getFormattedToday(): string {
  try {
    return new Date().toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return new Date().toDateString();
  }
}

export const DashboardScreen = ({ navigation }: any) => {
  const { partnerDoc, isOnline, verificationStatus, toggleOnlineStatus, refreshPartnerDoc } =
    useAuth();
  const {
    activeJobs,
    upcomingJobs,
    pausedJobs,
    incomingRequests,
    completedJobs,
    acceptBooking,
    declineBooking,
    refreshBookings,
  } = useBookings();
  const {
    wallet,
    todayEarnings,
    thisMonthEarnings,
    refreshWallet,
  } = useWallet();

  const [refreshing, setRefreshing] = useState(false);
  const [dutyLoading, setDutyLoading] = useState(false);
  const [cachedSummary, setCachedSummary] = useState<{
    todayEarnings?: number;
    thisMonthEarnings?: number;
    walletBalance?: number;
  } | null>(null);

  useEffect(() => {
    if (!partnerDoc?.id) return;
    AsyncStorage.getItem(`rs_partner_dashboard_cache_v1_${partnerDoc.id}`)
      .then((raw) => {
        if (raw) setCachedSummary(JSON.parse(raw));
      })
      .catch(() => {});
  }, [partnerDoc?.id]);

  useEffect(() => {
    if (!partnerDoc?.id || !wallet) return;
    const payload = {
      todayEarnings,
      thisMonthEarnings,
      walletBalance: wallet.balanceRupees,
    };
    AsyncStorage.setItem(
      `rs_partner_dashboard_cache_v1_${partnerDoc.id}`,
      JSON.stringify(payload),
    ).catch(() => {});
  }, [partnerDoc?.id, todayEarnings, thisMonthEarnings, wallet]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshPartnerDoc(), refreshBookings(), refreshWallet()]);
    setRefreshing(false);
  };

  const handleToggleDuty = async () => {
    setDutyLoading(true);
    const res = await toggleOnlineStatus();
    setDutyLoading(false);
    if (!res.ok && res.error) {
      Alert.alert("Duty Status", res.error);
    }
  };

  const currentJob = activeJobs[0] || pausedJobs[0] || upcomingJobs[0];
  const displayToday = wallet ? todayEarnings : (cachedSummary?.todayEarnings ?? 0);
  const displayMonth = wallet ? thisMonthEarnings : (cachedSummary?.thisMonthEarnings ?? 0);
  const walletBalance = wallet
    ? wallet.balanceRupees
    : (cachedSummary?.walletBalance ?? 0);
  const pendingDues = wallet?.todayCashDueRupees || 0;
  const completedCount = Math.max(
    completedJobs.length,
    Number(partnerDoc?.completedBookings || 0),
  );
  const unreadAlertsCount = incomingRequests.length + pausedJobs.length + (pendingDues > 0 ? 1 : 0);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {/* Compact Header Bar */}
      <View style={styles.topBar}>
        <View style={{ flex: 1, paddingRight: SPACING.sm }}>
          <Text style={styles.dateText}>{getFormattedToday()}</Text>
          <Text style={styles.greeting} numberOfLines={1}>
            {getGreeting()}, {(partnerDoc?.name || "Partner").split(" ")[0]}
          </Text>
          <View style={styles.statusRow}>
            <View style={styles.kycPill}>
              <Ionicons name="shield-checkmark" size={11} color={COLORS.successDark} />
              <Text style={styles.kycPillText}>
                {verificationStatus === "active" || verificationStatus === "approved"
                  ? "KYC Verified"
                  : verificationStatus.toUpperCase()}
              </Text>
            </View>
            {partnerDoc?.city ? (
              <Text style={styles.cityLabel} numberOfLines={1}>
                · {partnerDoc.city}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.rightControls}>
          <AvailabilityToggle compact />
          <TouchableOpacity
            onPress={() => navigation.navigate("Alerts")}
            style={styles.iconBtn}
            accessibilityLabel="Notifications"
          >
            <Ionicons name="notifications-outline" size={20} color={COLORS.text} />
            {unreadAlertsCount > 0 ? (
              <View style={styles.notifBadge}>
                <Text style={styles.notifBadgeText}>
                  {unreadAlertsCount > 9 ? "9+" : unreadAlertsCount}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>
      </View>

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
        {/* Incoming Urgent Job Requests Banner */}
        {incomingRequests.length > 0 ? (
          <View style={{ marginBottom: SPACING.md }}>
            {incomingRequests.slice(0, 2).map((req) => (
              <IncomingRequestBanner
                key={req.id}
                request={req}
                onAccept={acceptBooking}
                onDecline={declineBooking}
                onView={(id) => navigation.navigate("JobDetail", { bookingId: id })}
              />
            ))}
          </View>
        ) : null}

        {/* Earnings Overview Card */}
        <View style={styles.earningsCard}>
          <View style={styles.earningsTopRow}>
            <View>
              <Text style={styles.earningsCaption}>WALLET BALANCE</Text>
              <Text style={styles.walletHeroValue}>₹{Math.round(walletBalance)}</Text>
            </View>
            <TouchableOpacity
              onPress={() => navigation.navigate("Earnings")}
              style={styles.walletPillBtn}
            >
              <Text style={styles.walletPillBtnText}>Open Wallet</Text>
              <Ionicons name="arrow-forward" size={13} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <View style={styles.earningsGrid}>
            <View style={styles.earningMetric}>
              <Text style={styles.metricLabel}>Today</Text>
              <Text style={styles.metricVal}>₹{Math.round(displayToday)}</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.earningMetric}>
              <Text style={styles.metricLabel}>This Month</Text>
              <Text style={styles.metricVal}>₹{Math.round(displayMonth)}</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.earningMetric}>
              <Text style={styles.metricLabel}>Completed</Text>
              <Text style={styles.metricVal}>{completedCount}</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.earningMetric}>
              <Text style={styles.metricLabel}>Pending Dues</Text>
              <Text
                style={[
                  styles.metricVal,
                  pendingDues > 0 && { color: "#FCA5A5" },
                ]}
              >
                ₹{Math.round(pendingDues)}
              </Text>
            </View>
          </View>
        </View>

        {/* Booking Counts Strip */}
        <Text style={styles.sectionTitle}>Booking Overview</Text>
        <View style={styles.countsGrid}>
          {[
            {
              label: "New",
              count: incomingRequests.length,
              tab: "Requests",
              color: COLORS.warningDark,
              bg: COLORS.warningLight,
            },
            {
              label: "Upcoming",
              count: upcomingJobs.length,
              tab: "Upcoming",
              color: COLORS.primaryDark,
              bg: COLORS.primaryLight,
            },
            {
              label: "Active",
              count: activeJobs.length,
              tab: "Active",
              color: COLORS.info,
              bg: COLORS.infoLight,
            },
            {
              label: "Paused",
              count: pausedJobs.length,
              tab: "Paused",
              color: "#7C3AED",
              bg: "#F5F3FF",
            },
            {
              label: "Done",
              count: completedJobs.length,
              tab: "History",
              color: COLORS.successDark,
              bg: COLORS.successLight,
            },
          ].map((tile) => (
            <TouchableOpacity
              key={tile.label}
              onPress={() => navigation.navigate("Jobs", { initialTab: tile.tab })}
              activeOpacity={0.75}
              style={styles.countTile}
            >
              <View style={[styles.countCircle, { backgroundColor: tile.bg }]}>
                <Text style={[styles.countNumber, { color: tile.color }]}>
                  {tile.count}
                </Text>
              </View>
              <Text style={styles.countLabel} numberOfLines={1}>
                {tile.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Quick Actions */}
        <Text style={styles.sectionTitle}>Quick Actions</Text>
        <View style={styles.quickRow}>
          {[
            {
              label: "My Jobs",
              icon: "briefcase-outline",
              onPress: () => navigation.navigate("Jobs"),
            },
            {
              label: "Wallet",
              icon: "wallet-outline",
              onPress: () => navigation.navigate("Earnings"),
            },
            {
              label: "Settle Dues",
              icon: "cash-outline",
              onPress: () => navigation.navigate("CashSettlement"),
            },
            {
              label: "Support",
              icon: "headset-outline",
              onPress: () => navigation.navigate("PartnerSupport"),
            },
          ].map((qa) => (
            <TouchableOpacity
              key={qa.label}
              onPress={qa.onPress}
              activeOpacity={0.75}
              style={styles.quickPill}
            >
              <View style={styles.quickIconCircle}>
                <Ionicons name={qa.icon as any} size={18} color={COLORS.primary} />
              </View>
              <Text style={styles.quickPillLabel} numberOfLines={1}>
                {qa.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Priority / Current Job */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {activeJobs.length > 0
              ? "In Progress Now"
              : pausedJobs.length > 0
                ? "Paused Job Awaiting Resume"
                : "Next Upcoming Job"}
          </Text>
          <TouchableOpacity onPress={() => navigation.navigate("Jobs")}>
            <Text style={styles.sectionLink}>View All</Text>
          </TouchableOpacity>
        </View>

        {currentJob ? (
          <BookingCard
            booking={currentJob}
            onPress={() =>
              navigation.navigate("JobDetail", { bookingId: currentJob.id })
            }
          />
        ) : (
          <View style={styles.emptyJobCard}>
            <Ionicons name="checkmark-done-circle-outline" size={32} color={COLORS.primarySoft} />
            <Text style={styles.emptyJobTitle}>
              {isOnline ? "You're Online & Ready" : "You're Currently Offline"}
            </Text>
            <Text style={styles.emptyJobText}>
              {isOnline
                ? "Stay nearby your service area to receive matched customer jobs."
                : "Switch duty status Online above when ready to accept repairs."}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  dateText: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: "600",
  },
  greeting: {
    ...TYPOGRAPHY.h2,
    fontSize: 18,
    color: COLORS.text,
    marginTop: 1,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 3,
  },
  kycPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: COLORS.successLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  kycPillText: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    fontWeight: "700",
    color: COLORS.successDark,
  },
  cityLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: "600",
  },
  rightControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.backgroundSecondary,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  notifBadge: {
    position: "absolute",
    top: 3,
    right: 3,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: COLORS.danger,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  notifBadgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "800",
  },
  scrollContent: {
    padding: SPACING.md,
    paddingBottom: SPACING.xxxl,
  },
  earningsCard: {
    backgroundColor: COLORS.primaryDark,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    shadowColor: COLORS.primaryDark,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 5,
  },
  earningsTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: SPACING.md,
  },
  earningsCaption: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1,
    color: COLORS.primaryLight,
  },
  walletHeroValue: {
    ...TYPOGRAPHY.h1,
    fontSize: 28,
    color: "#FFFFFF",
    marginTop: 2,
  },
  walletPillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.primarySoft,
  },
  walletPillBtnText: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  earningsGrid: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: RADIUS.lg,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.xs,
  },
  earningMetric: {
    flex: 1,
    alignItems: "center",
  },
  metricDivider: {
    width: 1,
    height: 24,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  metricLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    color: COLORS.primaryLight,
  },
  metricVal: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 14,
    color: "#FFFFFF",
    marginTop: 2,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: SPACING.sm,
  },
  sectionTitle: {
    ...TYPOGRAPHY.h3,
    fontSize: 15,
    color: COLORS.text,
    marginBottom: SPACING.sm,
    marginTop: SPACING.xs,
  },
  sectionLink: {
    ...TYPOGRAPHY.small,
    color: COLORS.primary,
    fontWeight: "700",
  },
  countsGrid: {
    flexDirection: "row",
    gap: 6,
    marginBottom: SPACING.md,
  },
  countTile: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    paddingVertical: SPACING.sm,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  countCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  countNumber: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 15,
    fontWeight: "800",
  },
  countLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    fontWeight: "700",
    color: COLORS.textSecondary,
  },
  quickRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: SPACING.md,
  },
  quickPill: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    paddingVertical: SPACING.sm,
    paddingHorizontal: 4,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  quickIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  quickPillLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.text,
  },
  emptyJobCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyJobTitle: {
    ...TYPOGRAPHY.bodyBold,
    color: COLORS.text,
    marginTop: 6,
  },
  emptyJobText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    textAlign: "center",
    marginTop: 2,
  },
});
