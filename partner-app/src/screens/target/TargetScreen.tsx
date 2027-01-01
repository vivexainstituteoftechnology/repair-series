import React, { useEffect, useMemo, useState } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { TopBarActions } from "../../components/common/TopBarActions";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { navigateToRoute } from "../../navigation/navigationRef";
import { useBookings } from "../../context/BookingContext";
import {
  BusySlotRecord,
  subscribePartnerBusySlots,
} from "../../services/calendarService";
import {
  PartnerRankTier,
  RANK_THRESHOLDS,
  computePartnerTargetReport,
  formatHourNumber,
} from "../../services/partnerMetrics";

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

export const TargetScreen = ({ navigation }: any) => {
  const { partnerDoc } = useAuth();
  const { bookings } = useBookings();
  const { t } = useLanguage();
  const [busySlotsByDate, setBusySlotsByDate] = useState<
    Record<string, Record<number, BusySlotRecord>>
  >({});
  const [rewardsVisible, setRewardsVisible] = useState(false);
  const [rankInfoVisible, setRankInfoVisible] = useState(false);

  useEffect(() => {
    if (!partnerDoc?.id) return;
    return subscribePartnerBusySlots(partnerDoc.id, setBusySlotsByDate);
  }, [partnerDoc?.id]);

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

  const localizedRankName = (tier: PartnerRankTier) => {
    if (tier === "Gold") return t("target.goldRank");
    if (tier === "Silver") return t("target.silverRank");
    if (tier === "Bronze") return t("target.bronzeRank");
    return t("target.starterRank");
  };

  const localizedMetricTitle = (id: string, fallback: string) => {
    if (id === "rating") return t("home.rating");
    if (id === "peak_unavailable") {
      return `${formatHourNumber(report.peakUnavailableHours)} ${t("common.hours")}`;
    }
    return fallback;
  };

  return (
    <View style={styles.container}>
      <Header
        title={t("target.title")}
        subtitle={t("target.reviewCycle", { cycle: report.cycleLabel })}
        rightAction={<TopBarActions showCalendar showAlerts />}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Rank Tier Header Card */}
        <View style={styles.rankCard}>
          <View style={styles.rankHeaderRow}>
            <View style={{ flex: 1, paddingRight: SPACING.md }}>
              <Text style={styles.cycleText}>{report.cycleLabel}</Text>
              <Text style={styles.rankTitle}>
                {t("target.partnerRankTitle", { rank: localizedRankName(report.currentRank) })}
              </Text>
              <TouchableOpacity
                onPress={() => setRewardsVisible(true)}
                style={styles.rewardsLink}
                activeOpacity={0.7}
              >
                <Text style={styles.rewardsLinkText}>{t("target.viewRewards")}</Text>
                <Ionicons name="chevron-forward" size={14} color={COLORS.primaryDark} />
              </TouchableOpacity>
            </View>

            {/* Concentric Rank Emblem */}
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

          {/* Motivation & Weakest-Rank Notice */}
          <View style={styles.motivationBox}>
            <Ionicons name="trending-up" size={18} color={COLORS.primaryDark} />
            <Text style={styles.motivationText}>{t("target.weakestRankRule")}</Text>
          </View>
        </View>

        {/* Metrics Section */}
        <View style={styles.metricsSectionHeader}>
          <Text style={styles.metricsTitle}>{t("target.metrics")}</Text>
          <Text style={styles.metricsSub}>
            {t("target.nextReview", { date: report.nextReviewLabel })}
          </Text>
        </View>

        <View style={styles.metricsGrid}>
          {report.metrics.map((m) => (
            <TouchableOpacity
              key={m.id}
              onPress={() =>
                navigateToRoute(
                  "TargetMetricDetail",
                  {
                    metricId: m.id,
                    report,
                  },
                  navigation,
                )
              }
              activeOpacity={0.82}
              style={styles.metricCard}
            >
              <Text style={styles.metricCardTitle}>
                {m.id === "rating"
                  ? localizedMetricTitle(m.id, m.title)
                  : m.title}
              </Text>
              <Text style={styles.metricCardRule}>{m.targetHint}</Text>

              <View style={styles.metricValRow}>
                <Ionicons
                  name={m.meetsActiveRank ? "checkmark-circle" : "alert-circle"}
                  size={20}
                  color={m.meetsActiveRank ? "#059669" : COLORS.warningDark}
                />
                <Text style={styles.metricBigVal}>{m.displayValue}</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>

        {/* Footer Rank Guides & Quick Links */}
        <View style={styles.linksCard}>
          <TouchableOpacity
            onPress={() => setRankInfoVisible(true)}
            style={styles.linkRow}
            activeOpacity={0.75}
          >
            <View style={styles.linkLeft}>
              <Ionicons name="information-circle-outline" size={20} color={COLORS.text} />
              <Text style={styles.linkText}>Rank kaise kaam karti hai?</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            onPress={() => navigateToRoute("PastRanks", undefined, navigation)}
            style={styles.linkRow}
            activeOpacity={0.75}
          >
            <View style={styles.linkLeft}>
              <Ionicons name="time-outline" size={20} color={COLORS.text} />
              <Text style={styles.linkText}>Pichali rank dekhein</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Rewards Sheet Modal */}
      <Modal
        visible={rewardsVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setRewardsVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t("target.viewRewards")}</Text>
              <TouchableOpacity onPress={() => setRewardsVisible(false)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            {[
              {
                tier: `${t("target.goldRank")} Partner`,
                color: "#CA8A04",
                bg: "#FEF9C3",
                perks: `${t("target.keepPeakGold")} · ${t("target.keepWeekendGold")}`,
              },
              {
                tier: `${t("target.silverRank")} Partner`,
                color: "#475569",
                bg: "#F1F5F9",
                perks: `${t("target.keepPeakSilver")} · ${t("target.keepWeekendSilver")}`,
              },
              {
                tier: `${t("target.bronzeRank")} Partner`,
                color: COLORS.primaryDark,
                bg: COLORS.primaryLight,
                perks: `${t("target.keepPeakBronze")} · ${t("target.keepWeekendBronze")}`,
              },
            ].map((item) => (
              <View key={item.tier} style={[styles.rewardItem, { backgroundColor: item.bg }]}>
                <Text style={[styles.rewardTier, { color: item.color }]}>{item.tier}</Text>
                <Text style={styles.rewardPerks}>{item.perks}</Text>
              </View>
            ))}
          </View>
        </View>
      </Modal>

      {/* Rank Explanation Modal */}
      <Modal
        visible={rankInfoVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setRankInfoVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Rank kaise kaam karti hai?</Text>
              <TouchableOpacity onPress={() => setRankInfoVisible(false)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <Text style={styles.rankInfoBody}>
              Aapki overall rank sabse kam performance wale metric se decide hoti hai.
            </Text>
            <View style={{ gap: 8, marginTop: 6 }}>
              {(
                [
                  { label: "Gold", limits: RANK_THRESHOLDS.gold, bg: "#FEF9C3", color: "#854D0E" },
                  { label: "Silver", limits: RANK_THRESHOLDS.silver, bg: "#F1F5F9", color: "#334155" },
                  { label: "Bronze", limits: RANK_THRESHOLDS.bronze, bg: "#FDE7DD", color: "#9A4206" },
                ] as const
              ).map((row) => (
                <View key={row.label} style={[styles.rewardItem, { backgroundColor: row.bg }]}>
                  <Text style={[styles.rewardTier, { color: row.color }]}>{row.label} Partner</Text>
                  <Text style={styles.rewardPerks}>
                    Rating ≥ {row.limits.ratingMin} · Cancellations ≤ {row.limits.cancellationsMax} · Peak ≤ {row.limits.peakUnavailableMax}h · Weekend ≤ {row.limits.weekendUnavailableMax}h · Revisit ≤ {row.limits.revisitErrorMax}%
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scrollContent: { padding: SPACING.md, paddingBottom: 96, gap: SPACING.md },
  rankCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rankHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cycleText: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, fontWeight: "600" },
  rankTitle: { ...TYPOGRAPHY.h1, fontSize: 25, color: COLORS.text, marginTop: 2 },
  rewardsLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginTop: 6,
  },
  rewardsLinkText: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 13,
    color: COLORS.primaryDark,
  },
  rankEmblemOuter: {
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  rankEmblemInner: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
  },
  motivationBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginTop: SPACING.md,
  },
  motivationText: {
    ...TYPOGRAPHY.body,
    fontSize: 13,
    color: COLORS.text,
    flex: 1,
    lineHeight: 19,
  },
  metricsSectionHeader: { marginTop: SPACING.xs },
  metricsTitle: { ...TYPOGRAPHY.h2, fontSize: 19, color: COLORS.text },
  metricsSub: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, marginTop: 2 },
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  metricCard: {
    width: "48.6%",
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    minHeight: 132,
    justifyContent: "space-between",
  },
  metricCardTitle: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 14,
    color: COLORS.text,
    lineHeight: 19,
  },
  metricCardRule: {
    ...TYPOGRAPHY.small,
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4,
    lineHeight: 16,
  },
  metricValRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: SPACING.md,
  },
  metricBigVal: {
    ...TYPOGRAPHY.h2,
    fontSize: 20,
    fontWeight: "800",
    color: COLORS.text,
  },
  linksCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    paddingHorizontal: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: SPACING.md,
  },
  linkLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  linkText: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.text, flex: 1 },
  divider: { height: 1, backgroundColor: COLORS.borderLight },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: SPACING.xs,
  },
  modalTitle: { ...TYPOGRAPHY.h3, fontSize: 18, color: COLORS.text },
  rewardItem: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
  },
  rewardTier: { ...TYPOGRAPHY.bodyBold, fontSize: 14 },
  rewardPerks: { ...TYPOGRAPHY.caption, color: COLORS.text, marginTop: 3, lineHeight: 18 },
  rankInfoBody: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    color: COLORS.textSecondary,
    lineHeight: 21,
  },
});
