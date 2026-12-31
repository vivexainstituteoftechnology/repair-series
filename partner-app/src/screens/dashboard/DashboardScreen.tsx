import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Platform,
  StatusBar as RNStatusBar,
  ActivityIndicator,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../context/AuthContext";
import { useBookings } from "../../context/BookingContext";
import { useLanguage } from "../../context/LanguageContext";
import { getLanguageMeta } from "../../i18n";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { TopBarActions } from "../../components/common/TopBarActions";
import { IncomingRequestBanner } from "../../components/dashboard/IncomingRequestBanner";
import { navigateToRoute } from "../../navigation/navigationRef";
import {
  BusySlotRecord,
  formatDateKey,
  hasCustomerBookingInSlot,
  subscribePartnerBusySlots,
} from "../../services/calendarService";
import { BookingDoc } from "../../types/booking";
import {
  extractBookingDateKey,
  extractBookingStartMinutes,
  formatProminentBookingTime,
} from "../../utils/bookingDisplay";

function getFormattedToday(localeTag: string): string {
  try {
    return new Date().toLocaleDateString(localeTag, {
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
  const insets = useSafeAreaInsets();
  const {
    partnerDoc,
    verificationStatus,
    refreshPartnerDoc,
    isOnline,
    isOperational,
    toggleOnlineStatus,
  } = useAuth();
  const [dutySwitching, setDutySwitching] = useState(false);
  const { language, t } = useLanguage();
  const localeTag = getLanguageMeta(language).localeTag;
  const {
    bookings,
    activeJobs,
    upcomingJobs,
    pausedJobs,
    incomingRequests,
    completedJobs,
    cancelledJobs,
    acceptBooking,
    declineBooking,
    refreshBookings,
  } = useBookings();

  const [refreshing, setRefreshing] = useState(false);
  const [busySlotsByDate, setBusySlotsByDate] = useState<
    Record<string, Record<number, BusySlotRecord>>
  >({});

  useEffect(() => {
    if (!partnerDoc?.id) return;
    return subscribePartnerBusySlots(partnerDoc.id, setBusySlotsByDate);
  }, [partnerDoc?.id]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshPartnerDoc(), refreshBookings()]);
    setRefreshing(false);
  };

  const todayKey = formatDateKey(new Date());
  const todayBusySlots = busySlotsByDate[todayKey] || {};
  const todayBlockedCount = Object.values(todayBusySlots).filter(
    (s) => !hasCustomerBookingInSlot(s),
  ).length;

  const todaysBookings = useMemo(() => {
    const activeIds = new Set(activeJobs.map((b) => b.id));
    const pausedIds = new Set(pausedJobs.map((b) => b.id));
    const incomingIds = new Set(incomingRequests.map((b) => b.id));
    const priorityRank = (b: BookingDoc): number => {
      const st = String(b.status || "").toLowerCase();
      const lc = String(b.lifecycleStatus || "").toUpperCase();
      if (st === "completed" || lc === "COMPLETED" || lc === "VISIT_ONLY") return 4;
      if (activeIds.has(b.id)) return 0;
      if (pausedIds.has(b.id)) return 1;
      if (incomingIds.has(b.id)) return 2;
      return 3;
    };

    const byId = new Map<string, BookingDoc>();
    for (const b of bookings) {
      const st = String(b.status || "").toLowerCase();
      const asgn = String(b.assignmentStatus || "").toUpperCase();
      if (st === "cancelled" || asgn === "DECLINED" || asgn === "UNRESPONDED") {
        continue;
      }
      const bookingDate = extractBookingDateKey(b);
      const pauseReturnDate = String((b as any).currentPause?.expectedReturnDate || "").trim();
      if (bookingDate === todayKey || pauseReturnDate === todayKey) {
        byId.set(b.id, b);
      }
    }

    return Array.from(byId.values()).sort((a, b) => {
      const pa = priorityRank(a);
      const pb = priorityRank(b);
      if (pa !== pb) return pa - pb;
      return extractBookingStartMinutes(a) - extractBookingStartMinutes(b);
    });
  }, [bookings, activeJobs, pausedJobs, incomingRequests, todayKey]);

  const handleToggleDuty = async () => {
    if (!isOperational || dutySwitching) return;
    setDutySwitching(true);
    try {
      await toggleOnlineStatus();
    } finally {
      setDutySwitching(false);
    }
  };

  const nextTodayJob = useMemo(
    () =>
      todaysBookings.find((b) => {
        const st = String(b.status || "").toLowerCase();
        const lc = String(b.lifecycleStatus || "").toUpperCase();
        return st !== "completed" && lc !== "COMPLETED" && lc !== "VISIT_ONLY";
      }) || null,
    [todaysBookings],
  );
  const nextJobSubtitle = nextTodayJob
    ? `Next job at ${formatProminentBookingTime(nextTodayJob)}`
    : "No pending jobs today";
  const dutyLocationLabel =
    partnerDoc?.hubs?.[0]?.name ||
    partnerDoc?.assignedHubs?.[0]?.name ||
    partnerDoc?.city ||
    "Assigned Hub";

  const hr = new Date().getHours();
  const greetingText =
    hr < 12
      ? t("home.goodMorning")
      : hr < 17
        ? t("home.goodAfternoon")
        : t("home.goodEvening");

  const firstName = (partnerDoc?.name || t("home.partner")).split(" ")[0];
  const topInset = Math.max(
    insets.top,
    Platform.OS === "android" ? RNStatusBar.currentHeight || 0 : 0,
  );

  return (
    <View style={styles.container}>
      {/* Top Status Bar Header */}
      <View style={[styles.topBar, { paddingTop: topInset + SPACING.xs }]}>
        <View style={{ flex: 1, paddingRight: SPACING.sm }}>
          <Text style={styles.dateText}>{getFormattedToday(localeTag)}</Text>
          <Text style={styles.greeting} numberOfLines={1}>
            {greetingText}, {firstName}
          </Text>
          <View style={styles.statusRow}>
            <View style={styles.kycPill}>
              <Ionicons name="shield-checkmark" size={11} color={COLORS.successDark} />
              <Text style={styles.kycPillText}>
                {verificationStatus === "active" || verificationStatus === "approved"
                  ? t("home.kycVerified")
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

        <TopBarActions showCalendar showAlerts />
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

        {/* Duty Status & Jobs Card */}
        <View style={styles.dutyCard}>
          {/* Top Row: Duty Status + Interactive Online/Offline Pill Toggle */}
          <View style={styles.dutyTopRow}>
            <View style={{ flex: 1, paddingRight: SPACING.sm }}>
              <View style={styles.dutyTitleRow}>
                <View
                  style={[
                    styles.dutyDot,
                    { backgroundColor: isOnline ? "#10B981" : "#94A3B8" },
                  ]}
                />
                <Text style={styles.dutyTitle} numberOfLines={1}>
                  Duty Status: {isOnline ? "Online" : "Offline"}
                </Text>
              </View>
              <Text style={styles.dutySubtitle} numberOfLines={1}>
                {!isOperational
                  ? "Verification pending to go online"
                  : isOnline
                    ? "Ready for incoming jobs"
                    : "Go online to receive bookings"}
              </Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handleToggleDuty}
              disabled={!isOperational || dutySwitching}
              accessibilityRole="switch"
              accessibilityState={{ checked: isOnline, disabled: !isOperational }}
              accessibilityLabel="Toggle Duty Status Online or Offline"
              style={[
                styles.dutyPill,
                isOnline ? styles.dutyPillOnline : styles.dutyPillOffline,
                !isOperational && styles.dutyPillDisabled,
              ]}
            >
              {dutySwitching ? (
                <ActivityIndicator
                  size="small"
                  color={isOnline ? "#FFFFFF" : COLORS.textSecondary}
                />
              ) : (
                <>
                  {isOnline ? (
                    <Text style={styles.dutyPillTextOnline}>ONLINE</Text>
                  ) : null}
                  <View
                    style={[
                      styles.dutyPillKnob,
                      isOnline
                        ? styles.dutyPillKnobOnline
                        : styles.dutyPillKnobOffline,
                    ]}
                  />
                  {!isOnline ? (
                    <Text style={styles.dutyPillTextOffline}>OFFLINE</Text>
                  ) : null}
                </>
              )}
            </TouchableOpacity>
          </View>

          {/* Middle Row: 2-Column Operational Metric Tiles */}
          <View style={styles.metricTilesRow}>
            <TouchableOpacity
              activeOpacity={0.78}
              onPress={() => navigation.navigate("Jobs", { initialTab: "AaneWala" })}
              style={styles.metricTile}
            >
              <View style={styles.metricTileHeader}>
                <Text style={styles.metricTileLabel} numberOfLines={1}>
                  Today&apos;s Jobs
                </Text>
                <Ionicons name="calendar-outline" size={16} color={COLORS.primary} />
              </View>
              <Text style={styles.metricTileValue}>{todaysBookings.length}</Text>
              <Text style={styles.metricTileSub} numberOfLines={1}>
                {nextJobSubtitle}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.78}
              onPress={() => navigation.navigate("Jobs", { initialTab: "AaneWala" })}
              style={styles.metricTile}
            >
              <View style={styles.metricTileHeader}>
                <Text style={styles.metricTileLabel} numberOfLines={1}>
                  Upcoming Jobs
                </Text>
                <Ionicons name="briefcase-outline" size={16} color={COLORS.primary} />
              </View>
              <Text style={styles.metricTileValue}>
                {incomingRequests.length + upcomingJobs.length}
              </Text>
              <Text style={styles.metricTileSub} numberOfLines={1}>
                Scheduled ahead
              </Text>
            </TouchableOpacity>
          </View>

          {/* Bottom Operational Strip */}
          <View style={styles.dutyFooterDivider} />
          <View style={styles.dutyFooterRow}>
            <Ionicons name="location-outline" size={14} color={COLORS.primary} />
            <Text style={styles.dutyFooterText} numberOfLines={1}>
              Current Location: {dutyLocationLabel} · Active Duty (8:00 AM – 8:00 PM)
            </Text>
          </View>
        </View>

        {/* Booking Counts Strip */}
        <Text style={styles.sectionTitle}>{t("home.bookingOverview")}</Text>
        <View style={styles.countsGrid}>
          {[
            {
              label: t("home.upcoming"),
              count: incomingRequests.length + upcomingJobs.length,
              tab: "AaneWala",
              color: COLORS.primaryDark,
              bg: COLORS.primaryLight,
            },
            {
              label: t("home.active"),
              count: activeJobs.length,
              tab: "BaakiHai",
              color: COLORS.info,
              bg: COLORS.infoLight,
            },
            {
              label: t("home.paused"),
              count: pausedJobs.length,
              tab: "FollowUp",
              color: "#7C3AED",
              bg: "#F5F3FF",
            },
            {
              label: t("home.done"),
              count: completedJobs.length,
              tab: "PuraHua",
              color: COLORS.successDark,
              bg: COLORS.successLight,
            },
            {
              label: "Cancelled",
              count: cancelledJobs.length,
              tab: "Cancelled",
              color: COLORS.dangerDark,
              bg: COLORS.dangerLight,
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
        <Text style={styles.sectionTitle}>{t("home.quickActions")}</Text>
        <View style={styles.quickRow}>
          {[
            {
              label: t("tabs.jobs"),
              icon: "briefcase-outline",
              onPress: () => navigateToRoute("Jobs", undefined, navigation),
            },
            {
              label: t("home.calendar"),
              icon: "calendar-outline",
              onPress: () => navigateToRoute("Calendar", undefined, navigation),
            },
            {
              label: t("home.myHub"),
              icon: "map-outline",
              onPress: () => navigateToRoute("MyHub", undefined, navigation),
            },
            {
              label: t("home.support"),
              icon: "headset-outline",
              onPress: () => navigateToRoute("PartnerSupport", undefined, navigation),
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

        {/* Today's Bookings (Minimal JobsScreen-matching cards: time slot + customer name only) */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {t("home.todaysBookings", { count: todaysBookings.length })}
          </Text>
          <TouchableOpacity onPress={() => navigation.navigate("Jobs")}>
            <Text style={styles.sectionLink}>{t("home.viewAll")}</Text>
          </TouchableOpacity>
        </View>

        {todaysBookings.length > 0 ? (
          todaysBookings.map((job) => (
            <TouchableOpacity
              key={job.id}
              activeOpacity={0.82}
              onPress={() => navigation.navigate("JobDetail", { bookingId: job.id })}
              style={styles.minimalBookingCard}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.bookingTimeText} numberOfLines={1}>
                  {formatProminentBookingTime(job)}
                </Text>
                <Text style={styles.bookingCustomerName} numberOfLines={1}>
                  {job.customerName || t("common.customer")}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          ))
        ) : (
          <View style={styles.emptyJobCard}>
            <Ionicons name="checkmark-done-circle-outline" size={32} color={COLORS.primarySoft} />
            <Text style={styles.emptyJobTitle}>{t("home.noBookingsToday")}</Text>
            <Text style={styles.emptyJobText}>
              {todayBlockedCount > 0
                ? t("home.blockedHoursToday", { count: todayBlockedCount })
                : t("home.upcomingAppearHere")}
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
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
    paddingBottom: SPACING.sm,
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
  scrollContent: {
    padding: SPACING.md,
    paddingBottom: SPACING.xxxl,
  },
  dutyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
    marginBottom: SPACING.md,
    elevation: 2,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  dutyTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dutyTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dutyDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  dutyTitle: {
    ...TYPOGRAPHY.h3,
    fontSize: 16,
    fontWeight: "800",
    color: COLORS.text,
  },
  dutySubtitle: {
    ...TYPOGRAPHY.small,
    fontSize: 12,
    fontWeight: "500",
    color: COLORS.textSecondary,
    marginTop: 2,
    marginLeft: 17,
  },
  dutyPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minWidth: 88,
    height: 32,
    borderRadius: RADIUS.full,
    paddingHorizontal: 4,
  },
  dutyPillOnline: {
    backgroundColor: "#10B981",
    paddingLeft: 10,
  },
  dutyPillOffline: {
    backgroundColor: "#E2E8F0",
    paddingRight: 10,
  },
  dutyPillDisabled: {
    opacity: 0.6,
  },
  dutyPillKnob: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  dutyPillKnobOnline: {
    marginLeft: 6,
  },
  dutyPillKnobOffline: {
    marginRight: 6,
  },
  dutyPillTextOnline: {
    fontSize: 11,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: 0.4,
  },
  dutyPillTextOffline: {
    fontSize: 11,
    fontWeight: "800",
    color: "#475569",
    letterSpacing: 0.4,
  },
  metricTilesRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  metricTile: {
    flex: 1,
    backgroundColor: "#FFF8F3",
    borderWidth: 1,
    borderColor: "#F1DFD2",
    borderRadius: 12,
    padding: 12,
  },
  metricTileHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
  },
  metricTileLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.textSecondary,
    flex: 1,
  },
  metricTileValue: {
    fontSize: 24,
    fontWeight: "800",
    color: "#0F172A",
    marginTop: 6,
    letterSpacing: -0.5,
  },
  metricTileSub: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    fontWeight: "500",
    color: "#64748B",
    marginTop: 2,
  },
  dutyFooterDivider: {
    height: 1,
    backgroundColor: "#F1F5F9",
    marginTop: 12,
    marginBottom: 10,
  },
  dutyFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  dutyFooterText: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    fontWeight: "600",
    color: "#64748B",
    flex: 1,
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
  minimalBookingCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    marginBottom: SPACING.sm,
  },
  bookingTimeText: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.text,
    letterSpacing: -0.3,
  },
  bookingCustomerName: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    color: COLORS.textSecondary,
    marginTop: 2,
    fontWeight: "500",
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
