import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { EmptyState } from "../../components/common/EmptyState";
import { DayEarningsBottomSheet } from "../../components/earnings/DayEarningsBottomSheet";
import { PartnerApi } from "../../services/apiClient";
import { useBookings } from "../../context/BookingContext";
import { DayEarningsGroup, JobEarningEntry } from "../../types/wallet";
import { navigateToRoute } from "../../navigation/navigationRef";

function toMillis(raw: any): number {
  if (!raw) return 0;
  if (typeof raw === "object" && typeof raw.seconds === "number") return raw.seconds * 1000;
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? parsed : 0;
}

function toIstDateKey(ms: number): string {
  const d = new Date(ms + 330 * 60_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDayRowLabel(dateKey: string): { shortDate: string; weekday: string } {
  const parts = dateKey.split("-").map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return { shortDate: dateKey, weekday: "" };
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return {
    shortDate: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
    weekday: d.toLocaleDateString("en-IN", { weekday: "short" }),
  };
}

export const MonthlyEarningsDetailScreen = ({ navigation, route }: any) => {
  const { completedJobs } = useBookings();
  const params = route?.params || {};
  const now = new Date();
  const year = Number(params.year) || now.getFullYear();
  const month = Number(params.month) || now.getMonth() + 1;
  const monthKey =
    typeof params.monthKey === "string" && /^\d{4}-\d{2}$/.test(params.monthKey)
      ? params.monthKey
      : `${year}-${String(month).padStart(2, "0")}`;
  const monthLabel: string =
    params.monthLabel ||
    new Date(year, month - 1, 1).toLocaleDateString("en-IN", {
      month: "long",
      year: "numeric",
    });

  const [days, setDays] = useState<DayEarningsGroup[]>([]);
  const [totalEarnings, setTotalEarnings] = useState(0);
  const [totalJobs, setTotalJobs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedDay, setSelectedDay] = useState<DayEarningsGroup | null>(null);

  const fallbackFromBookings = useMemo(() => {
    const map = new Map<string, DayEarningsGroup>();
    for (const b of completedJobs) {
      const ms = toMillis(b.completedAt || b.updatedAt || b.createdAt);
      if (!ms) continue;
      const dateKey = toIstDateKey(ms);
      if (!dateKey.startsWith(monthKey)) continue;

      const earn =
        Number(
          b.financeSnapshot?.technicianFinalEarning ??
            b.partnerPayout ??
            b.technicianPayout,
        ) || Math.round(Number(b.amount || 0) * 0.7);
      const stLower = String(b.status || "").toLowerCase().trim();
      const lcUpper = String(b.lifecycleStatus || "").toUpperCase().trim();
      const payRaw = String(b.paymentMethod || b.paymentStatus || "").toUpperCase();
      const paymentMode: "CASH" | "ONLINE" | "VISIT_ONLY" =
        stLower === "visit only" || stLower === "visitonly" || lcUpper === "VISIT_ONLY"
          ? "VISIT_ONLY"
          : payRaw.includes("CASH")
            ? "CASH"
            : "ONLINE";

      const entry: JobEarningEntry = {
        bookingId: b.id,
        bookingCode: b.bookingCode || b.id.slice(-6).toUpperCase(),
        serviceName: b.serviceName || "Service",
        variationName: String(
          (b as Record<string, any>).variationName ||
            (b as Record<string, any>).serviceVariationTitle ||
            "",
        ).trim() || undefined,
        customerName: b.customerName || "Customer",
        completedAtMs: ms,
        dateKey,
        customerTotalRupees: Number(b.quotedFinalAmount ?? b.customerTotal ?? b.amount ?? 0),
        partnerEarningRupees: earn,
        paymentMethod: paymentMode === "CASH" ? "CASH" : "ONLINE",
        paymentMode,
      };

      const grp = map.get(dateKey) || {
        dateKey,
        totalEarningsRupees: 0,
        jobsCount: 0,
        bookings: [],
      };
      grp.totalEarningsRupees = Math.round((grp.totalEarningsRupees + earn) * 100) / 100;
      grp.jobsCount += 1;
      grp.bookings.push(entry);
      map.set(dateKey, grp);
    }

    const sortedDays = Array.from(map.values())
      .map((g) => ({
        ...g,
        bookings: g.bookings.sort((a, b) => b.completedAtMs - a.completedAtMs),
      }))
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    return {
      days: sortedDays,
      totalEarnings: sortedDays.reduce((s, d) => s + d.totalEarningsRupees, 0),
      totalJobs: sortedDays.reduce((s, d) => s + d.jobsCount, 0),
    };
  }, [completedJobs, monthKey]);

  const fetchMonthDetail = useCallback(async () => {
    try {
      const res = await PartnerApi.getMonthlyEarnings(monthKey);
      if (res?.monthDetail) {
        setDays(res.monthDetail.days || []);
        setTotalEarnings(Number(res.monthDetail.totalEarningsRupees || 0));
        setTotalJobs(Number(res.monthDetail.totalJobs || 0));
        return;
      }
      setDays(fallbackFromBookings.days);
      setTotalEarnings(fallbackFromBookings.totalEarnings);
      setTotalJobs(fallbackFromBookings.totalJobs);
    } catch {
      setDays(fallbackFromBookings.days);
      setTotalEarnings(fallbackFromBookings.totalEarnings);
      setTotalJobs(fallbackFromBookings.totalJobs);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [monthKey, fallbackFromBookings]);

  useEffect(() => {
    setLoading(true);
    void fetchMonthDetail();
  }, [fetchMonthDetail]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchMonthDetail();
  }, [fetchMonthDetail]);

  return (
    <View style={styles.container}>
      <Header
        title={`${monthLabel} Earnings`}
        subtitle="Day-wise completed booking payouts"
        showBack
        onBack={() => navigation.goBack()}
      />

      {/* Summary Strip */}
      <View style={styles.summaryStrip}>
        <View style={styles.summaryCol}>
          <Text style={styles.summaryLabel}>Total Earned</Text>
          <Text style={styles.summaryAmount}>
            ₹{Math.round(totalEarnings).toLocaleString("en-IN")}
          </Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryCol}>
          <Text style={styles.summaryLabel}>Total Jobs</Text>
          <Text style={styles.summaryJobs}>{totalJobs}</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading {monthLabel} earnings...</Text>
        </View>
      ) : (
        <FlatList
          data={days}
          keyExtractor={(item) => item.dateKey}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={COLORS.primary}
            />
          }
          renderItem={({ item }) => {
            const { shortDate, weekday } = formatDayRowLabel(item.dateKey);
            return (
              <TouchableOpacity
                activeOpacity={0.78}
                onPress={() => setSelectedDay(item)}
                style={styles.dayCard}
              >
                <View style={styles.dayLeft}>
                  <View style={styles.dateBadge}>
                    <Text style={styles.dateBadgeText}>{shortDate}</Text>
                    <Text style={styles.dateBadgeSub}>{weekday}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.dayTitle}>
                      {item.jobsCount} Booking{item.jobsCount === 1 ? "" : "s"}
                    </Text>
                    <Text style={styles.dayHint}>Tap to view booking breakdown</Text>
                  </View>
                </View>

                <View style={styles.dayRight}>
                  <Text style={styles.dayAmt}>
                    ₹{Math.round(item.totalEarningsRupees).toLocaleString("en-IN")}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
                </View>
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <EmptyState
              icon="calendar-outline"
              title={`No Earnings in ${monthLabel}`}
              subtitle="Completed and credited bookings for this month will appear here day by day."
            />
          }
        />
      )}

      <DayEarningsBottomSheet
        visible={Boolean(selectedDay)}
        day={selectedDay}
        onClose={() => setSelectedDay(null)}
        onPressBooking={(bookingId) => {
          setSelectedDay(null);
          navigateToRoute("JobDetail", { bookingId }, navigation);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  summaryStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.card,
    marginHorizontal: SPACING.md,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.md,
  },
  summaryCol: {
    flex: 1,
  },
  summaryDivider: {
    width: 1,
    height: 36,
    backgroundColor: COLORS.border,
    marginHorizontal: SPACING.md,
  },
  summaryLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    fontWeight: "600",
    color: COLORS.textSecondary,
  },
  summaryAmount: {
    fontSize: 22,
    fontWeight: "800",
    color: COLORS.primary,
    marginTop: 2,
  },
  summaryJobs: {
    fontSize: 22,
    fontWeight: "800",
    color: COLORS.text,
    marginTop: 2,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xl,
  },
  loadingText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    marginTop: SPACING.sm,
  },
  listContent: {
    padding: SPACING.md,
    paddingBottom: 96,
    flexGrow: 1,
  },
  dayCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    marginBottom: SPACING.sm,
  },
  dayLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    paddingRight: SPACING.sm,
  },
  dateBadge: {
    minWidth: 58,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: "#FED7AA",
    alignItems: "center",
  },
  dateBadgeText: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.primaryDark,
  },
  dateBadgeSub: {
    fontSize: 10,
    fontWeight: "600",
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  dayTitle: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 14,
    color: COLORS.text,
  },
  dayHint: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  dayRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  dayAmt: {
    fontSize: 16,
    fontWeight: "800",
    color: COLORS.text,
  },
});
