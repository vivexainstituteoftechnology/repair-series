import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Linking,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useBookings } from "../../context/BookingContext";
import { useLanguage } from "../../context/LanguageContext";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { EmptyState } from "../../components/common/EmptyState";
import { Header } from "../../components/common/Header";
import { TopBarActions } from "../../components/common/TopBarActions";
import { StatusBadge } from "../../components/booking/StatusBadge";
import { BookingDoc } from "../../types/booking";
import { navigateToRoute } from "../../navigation/navigationRef";
import { formatDateKey } from "../../services/calendarService";
import { openMapsNavigation } from "../../services/locationService";
import {
  evaluateCustomerCallEligibility,
  verifyAndDialCustomer,
  useServerNow,
} from "../../hooks/useServerCallGate";
import {
  extractBookingDateKey,
  extractBookingStartMinutes,
  formatProminentBookingTime,
} from "../../utils/bookingDisplay";

export type MyJobsSectionKey =
  | "AaneWala"
  | "BaakiHai"
  | "FollowUp"
  | "PuraHua"
  | "Cancelled";

function resolveInitialSection(rawParam: unknown): MyJobsSectionKey {
  const s = String(rawParam || "").toLowerCase();
  if (s === "baakihai" || s === "active") return "BaakiHai";
  if (s === "followup" || s === "paused") return "FollowUp";
  if (s === "cancelled" || s === "canceled") return "Cancelled";
  if (s === "purahua" || s === "history" || s === "completed") return "PuraHua";
  return "AaneWala";
}

interface BookingDateSection {
  dateKey: string;
  title: string;
  data: BookingDoc[];
}

export const JobsScreen = ({ navigation, route }: any) => {
  const {
    bookings,
    activeJobs,
    incomingRequests,
    upcomingJobs,
    pausedJobs,
    completedJobs,
    cancelledJobs,
    refreshBookings,
  } = useBookings();
  const { t, getRelativeDateLabel } = useLanguage();
  const serverNowMs = useServerNow();

  const [selectedSection, setSelectedSection] = useState<MyJobsSectionKey>(
    resolveInitialSection(route?.params?.initialTab),
  );
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (route?.params?.initialTab) {
      setSelectedSection(resolveInitialSection(route.params.initialTab));
    }
  }, [route?.params?.initialTab]);

  const sectionBuckets = useMemo(() => {
    // 1. Aane Wala: Scheduled upcoming & new incoming requests
    const aaneMap = new Map<string, BookingDoc>();
    for (const item of [...incomingRequests, ...upcomingJobs]) {
      aaneMap.set(item.id, item);
    }

    // 2. Baaki Hai: Pending / Active in-progress work
    const baakiMap = new Map<string, BookingDoc>();
    for (const item of activeJobs) {
      baakiMap.set(item.id, item);
    }

    // 3. Follow Up: Paused visits, pending pause requests, and open revisits
    const followMap = new Map<string, BookingDoc>();
    for (const item of pausedJobs) {
      followMap.set(item.id, item);
    }
    for (const item of bookings) {
      const st = String(item.status || "").toLowerCase();
      if (st === "completed" || st === "cancelled") continue;
      if (
        item.pauseRequest?.status === "PENDING" ||
        Boolean(item.isRevisit)
      ) {
        followMap.set(item.id, item);
      }
    }

    // 4. Pura Hua: Completed / Visit Only ONLY (never Cancelled)
    const puraMap = new Map<string, BookingDoc>();
    for (const item of completedJobs) {
      puraMap.set(item.id, item);
    }

    // 5. Cancelled: Strictly cancelled / declined history
    const cancelMap = new Map<string, BookingDoc>();
    for (const item of cancelledJobs) {
      cancelMap.set(item.id, item);
    }

    return {
      AaneWala: Array.from(aaneMap.values()),
      BaakiHai: Array.from(baakiMap.values()),
      FollowUp: Array.from(followMap.values()),
      PuraHua: Array.from(puraMap.values()),
      Cancelled: Array.from(cancelMap.values()),
    };
  }, [bookings, activeJobs, incomingRequests, upcomingJobs, pausedJobs, completedJobs, cancelledJobs]);

  const TABS: Array<{ key: MyJobsSectionKey; label: string; count: number }> = useMemo(
    () => [
      { key: "AaneWala", label: t("jobs.sectionAaneWala"), count: sectionBuckets.AaneWala.length },
      { key: "BaakiHai", label: t("jobs.sectionBaakiHai"), count: sectionBuckets.BaakiHai.length },
      { key: "FollowUp", label: t("jobs.sectionFollowUp"), count: sectionBuckets.FollowUp.length },
      { key: "PuraHua", label: t("jobs.sectionPuraHua"), count: sectionBuckets.PuraHua.length },
      { key: "Cancelled", label: "Cancelled", count: sectionBuckets.Cancelled.length },
    ],
    [t, sectionBuckets],
  );

  const groupedSections: BookingDateSection[] = useMemo(() => {
    const items = sectionBuckets[selectedSection] || [];
    const now = new Date();
    const todayKey = formatDateKey(now);
    const tomorrowKey = formatDateKey(
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1),
    );

    const byDate = new Map<string, BookingDoc[]>();
    for (const booking of items) {
      const dk = extractBookingDateKey(booking);
      const list = byDate.get(dk) || [];
      list.push(booking);
      byDate.set(dk, list);
    }

    const descending = selectedSection === "PuraHua" || selectedSection === "Cancelled";
    const sortedDateKeys = Array.from(byDate.keys()).sort((a, b) => {
      if (descending) return b.localeCompare(a);
      // Active lists: Today ALWAYS at the very top, then upcoming ascending, then past
      if (a === todayKey && b !== todayKey) return -1;
      if (b === todayKey && a !== todayKey) return 1;
      const aFuture = a > todayKey;
      const bFuture = b > todayKey;
      if (aFuture && !bFuture) return -1;
      if (!aFuture && bFuture) return 1;
      return aFuture ? a.localeCompare(b) : b.localeCompare(a);
    });

    return sortedDateKeys.map((dk) => {
      const dayItems = (byDate.get(dk) || []).sort((a, b) => {
        const ta = extractBookingStartMinutes(a);
        const tb = extractBookingStartMinutes(b);
        return descending ? tb - ta : ta - tb;
      });
      return {
        dateKey: dk,
        title: getRelativeDateLabel(dk, todayKey, tomorrowKey),
        data: dayItems,
      };
    });
  }, [sectionBuckets, selectedSection, getRelativeDateLabel]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refreshBookings();
    setRefreshing(false);
  }, [refreshBookings]);

  const handleCallCustomer = useCallback(
    (item: BookingDoc) => {
      const eligibility = evaluateCustomerCallEligibility(item, serverNowMs);
      void verifyAndDialCustomer(item.id, eligibility);
    },
    [serverNowMs],
  );

  const handleNavigateCustomer = useCallback((item: BookingDoc) => {
    const destLat = item.address?.lat ?? item.address?.latitude ?? item.latitude;
    const destLng = item.address?.lng ?? item.address?.longitude ?? item.longitude;
    const addressLine =
      [item.address?.line1, item.address?.line2, item.address?.city, item.address?.pincode]
        .filter(Boolean)
        .join(", ") || item.customerAddress || "";
    openMapsNavigation(addressLine, destLat, destLng).catch((err: any) => {
      Alert.alert("Navigation", err?.message || "Location unavailable.");
    });
  }, []);

  const renderCard = useCallback(
    ({ item }: { item: BookingDoc }) => {
      const eligibility = evaluateCustomerCallEligibility(item, serverNowMs);
      const callDisabled = !eligibility.eligible;
      const timeDisplay = formatProminentBookingTime(item);
      const customerDisplay = item.customerName || t("common.customer");

      return (
        <TouchableOpacity
          activeOpacity={0.82}
          onPress={() => navigateToRoute("JobDetail", { bookingId: item.id }, navigation)}
          style={styles.compactCard}
        >
          <View style={styles.cardLeft}>
            <View style={styles.statusRow}>
              <StatusBadge
                status={item.status}
                lifecycleStatus={item.lifecycleStatus}
                assignmentStatus={item.assignmentStatus}
                size="sm"
              />
            </View>
            <Text style={styles.timeText} numberOfLines={1}>
              {timeDisplay}
            </Text>
            <Text style={styles.customerName} numberOfLines={1}>
              {customerDisplay}
            </Text>
          </View>

          <View style={styles.actionButtonsGroup}>
            <TouchableOpacity
              onPress={() => handleCallCustomer(item)}
              activeOpacity={callDisabled ? 0.65 : 0.72}
              style={[styles.iconActionBtn, callDisabled && styles.iconActionBtnDisabled]}
              accessibilityLabel={t("common.call")}
            >
              <Ionicons
                name={callDisabled ? "call-outline" : "call"}
                size={19}
                color={callDisabled ? COLORS.textMuted : COLORS.successDark}
              />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => handleNavigateCustomer(item)}
              activeOpacity={0.72}
              style={styles.iconActionBtn}
              accessibilityLabel={t("common.navigate")}
            >
              <MaterialCommunityIcons
                name="directions"
                size={21}
                color={COLORS.text}
              />
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      );
    },
    [navigation, t, handleCallCustomer, handleNavigateCustomer, serverNowMs],
  );

  const emptyMessageKey =
    selectedSection === "AaneWala"
      ? "jobs.emptyAaneWala"
      : selectedSection === "BaakiHai"
        ? "jobs.emptyBaakiHai"
        : selectedSection === "FollowUp"
          ? "jobs.emptyFollowUp"
          : "jobs.emptyPuraHua";
  const currentTabLabel = TABS.find((x) => x.key === selectedSection)?.label || "";
  const emptySubtitle =
    selectedSection === "Cancelled"
      ? "No cancelled bookings found."
      : t(emptyMessageKey);

  return (
    <View style={styles.container}>
      <Header
        title={t("jobs.title")}
        subtitle={t("jobs.subtitle")}
        rightAction={<TopBarActions showCalendar showAlerts />}
      />

      {/* Top Section Underline Tabs: Aane Wala | Baaki Hai | Follow Up | Pura Hua | Cancelled */}
      <View style={styles.tabBarContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabBarScrollContent}
        >
        {TABS.map((tab) => {
          const active = selectedSection === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => setSelectedSection(tab.key)}
              activeOpacity={0.75}
              style={styles.tabItem}
            >
              <View style={styles.tabLabelRow}>
                <Text
                  numberOfLines={1}
                  style={[styles.tabText, active && styles.tabTextActive]}
                >
                  {tab.label}
                </Text>
                {tab.count > 0 ? (
                  <View style={[styles.countPill, active && styles.countPillActive]}>
                    <Text style={[styles.countPillText, active && styles.countPillTextActive]}>
                      {tab.count}
                    </Text>
                  </View>
                ) : null}
              </View>
              {active ? <View style={styles.activeUnderline} /> : <View style={styles.inactiveUnderline} />}
            </TouchableOpacity>
          );
        })}
        </ScrollView>
      </View>

      {/* Date-Grouped Bookings List (Aaj, Kal, Upcoming dates) */}
      <SectionList
        sections={groupedSections}
        keyExtractor={(item) => item.id}
        renderItem={renderCard}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeaderWrap}>
            <Text style={styles.sectionHeaderTitle}>{section.title}</Text>
          </View>
        )}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.listContent}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={7}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.primary}
          />
        }
        ListEmptyComponent={
          <EmptyState
            icon="briefcase-outline"
            title={t("jobs.emptyTitle", { section: currentTabLabel })}
            subtitle={emptySubtitle}
          />
        }
      />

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
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  tabBarContainer: {
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tabBarScrollContent: {
    flexDirection: "row",
    paddingHorizontal: SPACING.xs,
    minWidth: "100%",
  },
  tabItem: {
    alignItems: "center",
    paddingTop: 12,
    paddingHorizontal: 12,
  },
  tabLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 4,
    paddingBottom: 10,
  },
  tabText: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textSecondary,
  },
  tabTextActive: {
    color: COLORS.text,
    fontWeight: "800",
  },
  countPill: {
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  countPillActive: {
    backgroundColor: COLORS.primaryLight,
  },
  countPillText: {
    fontSize: 10,
    fontWeight: "700",
    color: COLORS.textSecondary,
  },
  countPillTextActive: {
    color: COLORS.primaryDark,
  },
  activeUnderline: {
    height: 2.5,
    width: "82%",
    backgroundColor: COLORS.text,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
  },
  inactiveUnderline: {
    height: 2.5,
    width: "82%",
    backgroundColor: "transparent",
  },
  listContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: 96,
    flexGrow: 1,
  },
  sectionHeaderWrap: {
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  sectionHeaderTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: COLORS.text,
    letterSpacing: -0.3,
  },
  compactCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: 15,
    marginBottom: SPACING.sm,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  cardLeft: {
    flex: 1,
    paddingRight: SPACING.md,
  },
  statusRow: {
    alignSelf: "flex-start",
    marginBottom: 8,
  },
  timeText: {
    fontSize: 19,
    fontWeight: "800",
    color: COLORS.text,
    letterSpacing: -0.3,
  },
  customerName: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    color: COLORS.textSecondary,
    marginTop: 3,
    fontWeight: "500",
  },
  actionButtonsGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconActionBtn: {
    width: 42,
    height: 42,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
  },
  iconActionBtnDisabled: {
    opacity: 0.4,
    backgroundColor: COLORS.backgroundSecondary,
  },
  helpFloatingBtn: {
    position: "absolute",
    right: SPACING.md,
    bottom: SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.secondary,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: RADIUS.full,
    elevation: 5,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 5,
  },
  helpFloatingText: {
    ...TYPOGRAPHY.caption,
    color: "#FFFFFF",
    fontWeight: "700",
  },
});
