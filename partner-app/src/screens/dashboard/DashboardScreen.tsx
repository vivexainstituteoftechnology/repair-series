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
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useAuth } from "../../context/AuthContext";
import { useBookings } from "../../context/BookingContext";
import { useLanguage } from "../../context/LanguageContext";
import { getLanguageMeta } from "../../i18n";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { TopBarActions } from "../../components/common/TopBarActions";
import { IncomingRequestBanner } from "../../components/dashboard/IncomingRequestBanner";
import { BookingCard } from "../../components/booking/BookingCard";
import { navigateToRoute } from "../../navigation/navigationRef";
import {
  BusySlotRecord,
  formatDateKey,
  hasCustomerBookingInSlot,
  subscribePartnerBusySlots,
} from "../../services/calendarService";
import { computePartnerTargetReport } from "../../services/partnerMetrics";
import { BookingDoc } from "../../types/booking";
import {
  extractBookingDateKey,
  extractBookingStartMinutes,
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
  const { partnerDoc, verificationStatus, refreshPartnerDoc } =
    useAuth();
  const { language, t } = useLanguage();
  const localeTag = getLanguageMeta(language).localeTag;
  const {
    bookings,
    activeJobs,
    upcomingJobs,
    pausedJobs,
    incomingRequests,
    completedJobs,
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

  const targetReport = useMemo(
    () =>
      computePartnerTargetReport({
        partnerDoc,
        bookings,
        busySlotsByDate,
      }),
    [partnerDoc, bookings, busySlotsByDate],
  );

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
  const availableSlotsToday = Math.max(0, 10 - Object.keys(todayBusySlots).length);

  const partnerCoords = useMemo(() => {
    const raw = (partnerDoc || {}) as Record<string, any>;
    const lat = Number(raw.location?.latitude ?? raw.location?.lat ?? raw.latitude ?? raw.lat);
    const lng = Number(raw.location?.longitude ?? raw.location?.lng ?? raw.longitude ?? raw.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { latitude: lat, longitude: lng } : null;
  }, [partnerDoc]);

  const todaysBookings = useMemo(() => {
    const activeIds = new Set(activeJobs.map((b) => b.id));
    const pausedIds = new Set(pausedJobs.map((b) => b.id));
    const incomingIds = new Set(incomingRequests.map((b) => b.id));
    const priorityRank = (b: BookingDoc): number => {
      const st = String(b.status || "").toLowerCase();
      const lc = String(b.lifecycleStatus || "").toUpperCase();
      if (st === "completed" || lc === "COMPLETED") return 4;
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

  const nextFutureJob = useMemo(() => {
    const todayIds = new Set(todaysBookings.map((b) => b.id));
    return (
      activeJobs.find((b) => !todayIds.has(b.id)) ||
      pausedJobs.find((b) => !todayIds.has(b.id)) ||
      upcomingJobs.find((b) => !todayIds.has(b.id)) ||
      null
    );
  }, [todaysBookings, activeJobs, pausedJobs, upcomingJobs]);
  const completedCount = Math.max(
    completedJobs.length,
    Number(partnerDoc?.completedBookings || 0),
  );
  const hasRatings =
    Number(partnerDoc?.ratingCount || 0) > 0 && Number(partnerDoc?.rating || 0) > 0;
  const ratingText = hasRatings ? Number(partnerDoc?.rating).toFixed(1) : t("home.new");

  const hr = new Date().getHours();
  const greetingText =
    hr < 12
      ? t("home.goodMorning")
      : hr < 17
        ? t("home.goodAfternoon")
        : t("home.goodEvening");

  const localizedRankName =
    targetReport.currentRank === "Gold"
      ? t("target.goldRank")
      : targetReport.currentRank === "Silver"
        ? t("target.silverRank")
        : targetReport.currentRank === "Bronze"
          ? t("target.bronzeRank")
          : t("target.starterRank");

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
            {greetingText}, {(partnerDoc?.name || t("home.partner")).split(" ")[0]}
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

        {/* Partner Status, Rank & Schedule Overview Hero Card (Wallet-Free Home) */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View>
              <Text style={styles.heroCaption}>{t("home.performance")}</Text>
              <View style={styles.rankRow}>
                <MaterialCommunityIcons
                  name="medal-outline"
                  size={22}
                  color={
                    targetReport.currentRank === "Gold"
                      ? "#FACC15"
                      : targetReport.currentRank === "Silver"
                        ? "#E2E8F0"
                        : "#FDBA74"
                  }
                />
                <Text style={styles.rankTitle}>
                  {t("target.partnerRankTitle", { rank: localizedRankName })}
                </Text>
              </View>
              <Text style={styles.heroSub}>
                {t("home.cycle", { label: targetReport.cycleLabel })}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => navigateToRoute("Target", undefined, navigation)}
              style={styles.heroPillBtn}
              activeOpacity={0.8}
            >
              <Text style={styles.heroPillBtnText}>{t("home.viewTargets")}</Text>
              <Ionicons name="arrow-forward" size={13} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <View style={styles.heroGrid}>
            <View style={styles.heroMetric}>
              <Text style={styles.metricLabel}>{t("home.completed")}</Text>
              <Text style={styles.metricVal}>{completedCount}</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.heroMetric}>
              <Text style={styles.metricLabel}>{t("home.rating")}</Text>
              <Text style={styles.metricVal}>{ratingText}</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.heroMetric}>
              <Text style={styles.metricLabel}>{t("home.openSlots")}</Text>
              <Text style={styles.metricVal}>{availableSlotsToday}/10</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.heroMetric}>
              <Text style={styles.metricLabel}>{t("home.activeNext")}</Text>
              <Text style={styles.metricVal}>
                {activeJobs.length + upcomingJobs.length}
              </Text>
            </View>
          </View>
        </View>

        {/* Booking Counts Strip */}
        <Text style={styles.sectionTitle}>{t("home.bookingOverview")}</Text>
        <View style={styles.countsGrid}>
          {[
            {
              label: t("home.new"),
              count: incomingRequests.length,
              tab: "AaneWala",
              color: COLORS.warningDark,
              bg: COLORS.warningLight,
            },
            {
              label: t("home.upcoming"),
              count: upcomingJobs.length,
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

        {/* All Today's Bookings */}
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
            <BookingCard
              key={job.id}
              booking={job}
              partnerCoords={partnerCoords}
              onPress={() => navigation.navigate("JobDetail", { bookingId: job.id })}
              onAccept={() => void acceptBooking(job.id)}
              onDecline={() => void declineBooking(job.id)}
            />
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

        {todaysBookings.length === 0 && nextFutureJob ? (
          <>
            <View style={[styles.sectionHeader, { marginTop: SPACING.md }]}>
              <Text style={styles.sectionTitle}>{t("home.nextUpcoming")}</Text>
            </View>
            <BookingCard
              booking={nextFutureJob}
              partnerCoords={partnerCoords}
              onPress={() => navigation.navigate("JobDetail", { bookingId: nextFutureJob.id })}
            />
          </>
        ) : null}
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
  heroCard: {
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
  heroTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: SPACING.md,
  },
  heroCaption: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1,
    color: COLORS.primaryLight,
  },
  rankRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 3,
  },
  rankTitle: {
    ...TYPOGRAPHY.h2,
    fontSize: 21,
    color: "#FFFFFF",
    fontWeight: "800",
  },
  heroSub: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    color: COLORS.primaryLight,
    marginTop: 2,
  },
  heroPillBtn: {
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
  heroPillBtnText: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  heroGrid: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
    borderRadius: RADIUS.lg,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.xs,
  },
  heroMetric: {
    flex: 1,
    alignItems: "center",
  },
  metricDivider: {
    width: 1,
    height: 24,
    backgroundColor: "rgba(255,255,255,0.2)",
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
