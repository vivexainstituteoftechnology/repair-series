import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Dimensions,
  Image,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { doc, onSnapshot } from "firebase/firestore";
import { useAuth } from "../../context/AuthContext";
import { useBookings } from "../../context/BookingContext";
import { useLanguage } from "../../context/LanguageContext";
import { getLanguageMeta } from "../../i18n";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { TopBarActions } from "../../components/common/TopBarActions";
import { IncomingRequestBanner } from "../../components/dashboard/IncomingRequestBanner";
import { navigateToRoute } from "../../navigation/navigationRef";
import { db } from "../../services/firebase";
import {
  BusySlotRecord,
  formatDateKey,
  hasCustomerBookingInSlot,
  subscribePartnerBusySlots,
} from "../../services/calendarService";
import {
  PartnerRankTier,
  computePartnerTargetReport,
} from "../../services/partnerMetrics";
import { BookingDoc } from "../../types/booking";
import {
  extractBookingDateKey,
  extractBookingStartMinutes,
  formatProminentBookingTime,
} from "../../utils/bookingDisplay";

interface PartnerHomeBanner {
  id: string;
  imageUrl: string;
  title?: string;
  link?: string;
  active?: boolean;
  order?: number;
}

const BANNER_HORIZONTAL_MARGIN = SPACING.md * 2;
const SCREEN_WIDTH = Dimensions.get("window").width;
const BANNER_WIDTH = Math.max(280, SCREEN_WIDTH - BANNER_HORIZONTAL_MARGIN);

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

function rankColors(rank: PartnerRankTier) {
  if (rank === "Gold") {
    return { outer: "#FACC15", inner: "#FEF08A", border: "#CA8A04", text: "#854D0E" };
  }
  if (rank === "Silver") {
    return { outer: "#CBD5E1", inner: "#F1F5F9", border: "#64748B", text: "#334155" };
  }
  if (rank === "Bronze") {
    return { outer: "#D97706", inner: "#FDE7DD", border: "#C45508", text: "#9A4206" };
  }
  return { outer: "#94A3B8", inner: "#E2E8F0", border: "#64748B", text: "#475569" };
}

export const DashboardScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const { partnerDoc, verificationStatus, refreshPartnerDoc } = useAuth();
  const { language, t } = useLanguage();
  const localeTag = getLanguageMeta(language).localeTag;
  const {
    bookings,
    activeJobs,
    pausedJobs,
    incomingRequests,
    acceptBooking,
    declineBooking,
    refreshBookings,
  } = useBookings();

  const [refreshing, setRefreshing] = useState(false);
  const [busySlotsByDate, setBusySlotsByDate] = useState<
    Record<string, Record<number, BusySlotRecord>>
  >({});
  const [banners, setBanners] = useState<PartnerHomeBanner[]>([]);
  const [bannerIdx, setBannerIdx] = useState(0);
  const bannerScrollRef = useRef<any>(null);

  useEffect(() => {
    if (!partnerDoc?.id) return;
    return subscribePartnerBusySlots(partnerDoc.id, setBusySlotsByDate);
  }, [partnerDoc?.id]);

  // Live Admin-controlled Partner App Home Banners (`settings/partnerBanners`)
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, "settings", "partnerBanners"),
      (snap) => {
        if (!snap.exists()) {
          setBanners([]);
          return;
        }
        const data = snap.data() || {};
        const raw = Array.isArray(data.items) ? data.items : [];
        const active = raw
          .map((it: any, idx: number) => ({
            id: String(it?.id || `pb_${idx}`),
            imageUrl: String(it?.imageUrl || "").trim(),
            title: String(it?.title || "").trim(),
            link: String(it?.link || "").trim(),
            active: it?.active !== false,
            order: Number.isFinite(Number(it?.order)) ? Number(it.order) : idx,
          }))
          .filter((b: PartnerHomeBanner) => b.active && b.imageUrl)
          .sort((a: PartnerHomeBanner, b: PartnerHomeBanner) => (a.order ?? 0) - (b.order ?? 0));
        setBanners(active);
        setBannerIdx(0);
      },
      () => setBanners([]),
    );
    return unsub;
  }, []);

  // Gentle auto-scroll when multiple banners exist
  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = setInterval(() => {
      setBannerIdx((prev) => {
        const next = (prev + 1) % banners.length;
        bannerScrollRef.current?.scrollTo({
          x: next * BANNER_WIDTH,
          animated: true,
        });
        return next;
      });
    }, 4500);
    return () => clearInterval(timer);
  }, [banners.length]);

  const onBannerMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetX = e.nativeEvent.contentOffset.x;
    const nextIdx = Math.round(offsetX / BANNER_WIDTH);
    if (nextIdx >= 0 && nextIdx < banners.length) {
      setBannerIdx(nextIdx);
    }
  };

  const handleBannerPress = (banner: PartnerHomeBanner) => {
    const link = String(banner.link || "").trim();
    if (!link) return;
    if (/^https?:\/\//i.test(link)) {
      void Linking.openURL(link).catch(() => undefined);
    } else {
      navigateToRoute(link, undefined, navigation);
    }
  };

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

  const report = useMemo(
    () =>
      computePartnerTargetReport({
        partnerDoc,
        bookings,
        busySlotsByDate,
      }),
    [partnerDoc, bookings, busySlotsByDate],
  );
  const badgePalette = rankColors(report.currentRank);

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
      {/* Clean Top Header */}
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

        {/* Dynamic Admin-Controlled Partner Home Banner Carousel */}
        {banners.length > 0 ? (
          <View style={styles.bannerSection}>
            <View style={styles.bannerFrame}>
              <ScrollView
                ref={bannerScrollRef}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={onBannerMomentumEnd}
                scrollEventThrottle={16}
              >
                {banners.map((b) => (
                  <TouchableOpacity
                    key={b.id}
                    activeOpacity={b.link ? 0.9 : 1}
                    onPress={() => handleBannerPress(b)}
                    style={{ width: BANNER_WIDTH }}
                  >
                    <Image
                      source={{ uri: b.imageUrl }}
                      style={styles.bannerImage}
                      resizeMode="cover"
                      accessibilityLabel={b.title || "Repair Series Partner Banner"}
                    />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            {banners.length > 1 ? (
              <View style={styles.dotsRow}>
                {banners.map((b, i) => (
                  <View
                    key={b.id}
                    style={[
                      styles.dot,
                      i === bannerIdx ? styles.dotActive : styles.dotInactive,
                    ]}
                  />
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Partner Rank Card */}
        <View style={styles.rankCard}>
          <View style={styles.rankHeaderRow}>
            <View style={{ flex: 1, paddingRight: SPACING.md }}>
              <Text style={styles.cycleText}>{report.cycleLabel}</Text>
              <Text style={styles.rankTitle}>{report.currentRank} partner</Text>
              <TouchableOpacity
                onPress={() => navigateToRoute("Target", undefined, navigation)}
                activeOpacity={0.7}
                style={styles.rewardsLink}
              >
                <Text style={styles.rewardsLinkText}>Rewards dekhein</Text>
                <Ionicons name="chevron-forward" size={14} color={COLORS.primaryDark} />
              </TouchableOpacity>
            </View>

            <View
              style={[
                styles.rankEmblemOuter,
                { backgroundColor: badgePalette.outer, borderColor: badgePalette.border },
              ]}
            >
              <View style={[styles.rankEmblemInner, { backgroundColor: badgePalette.inner }]}>
                <MaterialCommunityIcons
                  name="medal-outline"
                  size={28}
                  color={badgePalette.text}
                />
              </View>
            </View>
          </View>

          <View style={styles.rankInfoStrip}>
            <Ionicons name="trending-up" size={16} color={COLORS.primaryDark} />
            <Text style={styles.rankInfoText}>
              Final rank Weekday Peak aur Weekend metrics mein se kamzor wale ke hisaab se
              decide hoti hai.
            </Text>
          </View>
        </View>

        {/* Aaj ki Bookings */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            Aaj ki Bookings ({todaysBookings.length})
          </Text>
          <TouchableOpacity onPress={() => navigation.navigate("Jobs")}>
            <Text style={styles.sectionLink}>Sab dekhein</Text>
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
  bannerSection: {
    marginBottom: SPACING.md,
  },
  bannerFrame: {
    width: BANNER_WIDTH,
    aspectRatio: 16 / 9,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F1F5F9",
  },
  bannerImage: {
    width: BANNER_WIDTH,
    height: "100%",
    aspectRatio: 16 / 9,
  },
  dotsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 8,
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
  dotActive: {
    width: 16,
    backgroundColor: "#C45508",
  },
  dotInactive: {
    width: 6,
    backgroundColor: "#CBD5E1",
  },
  rankCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: SPACING.lg,
  },
  rankHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cycleText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12.5,
    color: COLORS.textSecondary,
    fontWeight: "600",
  },
  rankTitle: {
    ...TYPOGRAPHY.h1,
    fontSize: 24,
    fontWeight: "800",
    color: "#0F172A",
    marginTop: 2,
  },
  rewardsLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginTop: 6,
    alignSelf: "flex-start",
  },
  rewardsLinkText: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 13.5,
    color: COLORS.primaryDark,
  },
  rankEmblemOuter: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  rankEmblemInner: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
  },
  rankInfoStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFF8F3",
    borderWidth: 1,
    borderColor: "#F1DFD2",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: SPACING.md,
  },
  rankInfoText: {
    fontSize: 12.5,
    lineHeight: 18,
    color: "#334155",
    flex: 1,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: SPACING.sm,
  },
  sectionTitle: {
    ...TYPOGRAPHY.h3,
    fontSize: 16,
    fontWeight: "800",
    color: "#0F172A",
  },
  sectionLink: {
    ...TYPOGRAPHY.small,
    fontSize: 13,
    color: COLORS.primaryDark,
    fontWeight: "700",
  },
  minimalBookingCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    marginBottom: SPACING.sm,
  },
  bookingTimeText: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0F172A",
    letterSpacing: -0.3,
  },
  bookingCustomerName: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    color: "#64748B",
    marginTop: 2,
    fontWeight: "500",
  },
  emptyJobCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: SPACING.lg,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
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
