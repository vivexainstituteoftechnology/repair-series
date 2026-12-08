import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { useAuth } from "../../context/AuthContext";
import { useBookings } from "../../context/BookingContext";
import { useLanguage } from "../../context/LanguageContext";
import {
  BusySlotRecord,
  subscribePartnerBusySlots,
} from "../../services/calendarService";
import {
  PartnerTargetReport,
  TargetMetricId,
  computePartnerTargetReport,
  formatHourNumber,
} from "../../services/partnerMetrics";

export const TargetMetricDetailScreen = ({ route, navigation }: any) => {
  const { partnerDoc } = useAuth();
  const { bookings } = useBookings();
  const { t } = useLanguage();

  const metricId: TargetMetricId = route?.params?.metricId || "peak_unavailable";
  const initialReport: PartnerTargetReport | undefined = route?.params?.report;
  const [busySlotsByDate, setBusySlotsByDate] = useState<
    Record<string, Record<number, BusySlotRecord>>
  >({});

  useEffect(() => {
    if (!partnerDoc?.id) return;
    return subscribePartnerBusySlots(partnerDoc.id, setBusySlotsByDate);
  }, [partnerDoc?.id]);

  // Always compute live so calendar changes and language changes reflect immediately
  const liveReport = useMemo(
    () =>
      Object.keys(busySlotsByDate).length > 0 || partnerDoc
        ? computePartnerTargetReport({ partnerDoc, bookings, busySlotsByDate })
        : initialReport,
    [partnerDoc, bookings, busySlotsByDate, initialReport],
  );

  const metric =
    liveReport?.metrics?.find((m) => m.id === metricId) || liveReport?.metrics?.[0];

  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  if (!metric || !liveReport) {
    return (
      <View style={styles.container}>
        <Header title={t("target.metrics")} showBack onBack={() => navigation.goBack()} />
        <View style={styles.center}>
          <Text style={styles.emptyText}>{t("common.loading")}</Text>
        </View>
      </View>
    );
  }

  const tierWord =
    metric.achievedTier === "Gold"
      ? t("target.goldRank")
      : metric.achievedTier === "Silver"
        ? t("target.silverRank")
        : t("target.bronzeRank");

  let headlineText = metric.unitLabel;
  let statusBannerText = metric.statusBanner;
  let goldTargetText = metric.goldLimitLabel;
  let silverTargetText = metric.silverLimitLabel;
  let bronzeTargetText = metric.bronzeLimitLabel;
  let faqs = metric.faqs;

  if (metric.id === "peak_unavailable") {
    headlineText = t("target.peakHeadline", {
      hours: formatHourNumber(metric.numericValue),
    });
    statusBannerText = metric.meetsBronze
      ? t("target.peakUnderLimit", { tier: tierWord })
      : t("target.peakOverLimit");
    goldTargetText = t("target.keepPeakGold");
    silverTargetText = t("target.keepPeakSilver");
    bronzeTargetText = t("target.keepPeakBronze");
    faqs = [{ question: t("target.faqPeakQ"), answer: t("target.faqPeakA") }];
  } else if (metric.id === "weekend_unavailable") {
    headlineText = t("target.weekendHeadline", {
      hours: formatHourNumber(metric.numericValue),
    });
    statusBannerText = metric.meetsBronze
      ? t("target.weekendUnderLimit", { tier: tierWord })
      : t("target.weekendOverLimit");
    goldTargetText = t("target.keepWeekendGold");
    silverTargetText = t("target.keepWeekendSilver");
    bronzeTargetText = t("target.keepWeekendBronze");
    faqs = [{ question: t("target.faqWeekendQ"), answer: t("target.faqWeekendA") }];
  }

  return (
    <View style={styles.container}>
      <Header
        title=""
        showBack
        onBack={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Hero Value + Status Callout (Matching Reference Screenshots) */}
        <View style={styles.heroCard}>
          <Text style={styles.heroHeadline}>{headlineText}</Text>
          <Text style={styles.heroSub}>{liveReport.cycleLabel}</Text>

          <View style={styles.statusCallout}>
            <Ionicons
              name={metric.meetsBronze ? "thumbs-up-outline" : "alert-circle-outline"}
              size={18}
              color={metric.meetsBronze ? COLORS.successDark : COLORS.warningDark}
            />
            <Text style={styles.statusCalloutText}>{statusBannerText}</Text>
          </View>

          {/* Revisit Split Summary */}
          {metric.id === "revisit_error" ? (
            <View style={styles.revisitSplitRow}>
              <View style={styles.revisitTile}>
                <Text style={styles.revisitTileLabel}>Revisit Jobs</Text>
                <View style={styles.revisitValRow}>
                  <Ionicons name="close-circle" size={18} color={COLORS.dangerDark} />
                  <Text style={styles.revisitTileVal}>{liveReport.revisitCount} jobs</Text>
                </View>
              </View>
              <View style={styles.revisitTile}>
                <Text style={styles.revisitTileLabel}>Revisit Free Jobs</Text>
                <View style={styles.revisitValRow}>
                  <Ionicons name="checkmark-circle" size={18} color={COLORS.successDark} />
                  <Text style={styles.revisitTileVal}>
                    {Math.max(0, liveReport.completedInCycle - liveReport.revisitCount)} jobs
                  </Text>
                </View>
              </View>
            </View>
          ) : null}

          {/* Recent 10 Ratings Strip */}
          {metric.id === "rating" && liveReport.recentRatings.length > 0 ? (
            <View style={styles.ratingsStripBlock}>
              <Text style={styles.subHeading}>Recent ratings</Text>
              <View style={styles.ratingChipsRow}>
                {liveReport.recentRatings.map((r, i) => (
                  <View key={i} style={styles.ratingChip}>
                    <Text style={styles.ratingChipText}>{r}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {/* Date/Hour Breakdown Rows */}
          {metric.items.length > 0 ? (
            <View style={styles.itemsList}>
              {metric.items.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  disabled={!item.bookingId}
                  onPress={() => {
                    if (item.bookingId) {
                      navigation.navigate("JobDetail", { bookingId: item.bookingId });
                    }
                  }}
                  activeOpacity={item.bookingId ? 0.75 : 1}
                  style={styles.itemRow}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{item.title}</Text>
                  </View>
                  {item.value ? <Text style={styles.itemValue}>{item.value}</Text> : null}
                  {item.bookingId ? (
                    <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
                  ) : null}
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </View>

        {/* Rank Targets Card */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>{t("target.rankTargets")}</Text>

          <View style={styles.targetRow}>
            <MaterialCommunityIcons name="hexagon" size={20} color="#EAB308" />
            <Text style={styles.targetLabel}>{goldTargetText}</Text>
          </View>
          <View style={styles.targetRow}>
            <MaterialCommunityIcons name="shield" size={20} color="#94A3B8" />
            <Text style={styles.targetLabel}>{silverTargetText}</Text>
          </View>
          <View style={styles.targetRow}>
            <Ionicons name="disc" size={20} color={COLORS.primaryDark} />
            <Text style={styles.targetLabel}>{bronzeTargetText}</Text>
          </View>
        </View>

        {/* Learn More / Aur jaanein FAQ Accordion */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>{t("common.learnMore")}</Text>

          {faqs.map((faq, idx) => {
            const expanded = openFaqIdx === idx;
            return (
              <View key={idx} style={styles.faqItem}>
                <TouchableOpacity
                  onPress={() => setOpenFaqIdx(expanded ? null : idx)}
                  style={styles.faqHeader}
                  activeOpacity={0.75}
                >
                  <Text style={styles.faqQuestion}>{faq.question}</Text>
                  <Ionicons
                    name={expanded ? "chevron-up" : "chevron-down"}
                    size={18}
                    color={COLORS.textSecondary}
                  />
                </TouchableOpacity>
                {expanded ? <Text style={styles.faqAnswer}>{faq.answer}</Text> : null}
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyText: { ...TYPOGRAPHY.body, color: COLORS.textSecondary },
  scrollContent: { padding: SPACING.md, paddingBottom: SPACING.xxxl, gap: SPACING.md },
  heroCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  heroHeadline: { ...TYPOGRAPHY.h1, fontSize: 24, color: COLORS.text },
  heroSub: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, marginTop: 4 },
  statusCallout: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginTop: SPACING.md,
  },
  statusCalloutText: { ...TYPOGRAPHY.body, fontSize: 13.5, color: COLORS.text, flex: 1 },
  revisitSplitRow: { flexDirection: "row", gap: SPACING.sm, marginTop: SPACING.md },
  revisitTile: {
    flex: 1,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    backgroundColor: COLORS.background,
  },
  revisitTileLabel: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary },
  revisitValRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  revisitTileVal: { ...TYPOGRAPHY.h3, fontSize: 16, color: COLORS.text },
  ratingsStripBlock: { marginTop: SPACING.md },
  subHeading: { ...TYPOGRAPHY.bodyBold, fontSize: 14, color: COLORS.text, marginBottom: 8 },
  ratingChipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  ratingChip: {
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  ratingChipText: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.text },
  itemsList: { marginTop: SPACING.md },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  itemTitle: { ...TYPOGRAPHY.body, fontSize: 14, color: COLORS.text },
  itemValue: { ...TYPOGRAPHY.bodyBold, fontSize: 14, color: COLORS.text },
  sectionCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionTitle: { ...TYPOGRAPHY.h3, fontSize: 17, color: COLORS.text, marginBottom: SPACING.md },
  targetRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 7,
  },
  targetLabel: { ...TYPOGRAPHY.body, fontSize: 14, color: COLORS.text },
  faqItem: {
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    paddingVertical: SPACING.sm,
  },
  faqHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  faqQuestion: { ...TYPOGRAPHY.bodyBold, fontSize: 14, color: COLORS.text, flex: 1 },
  faqAnswer: {
    ...TYPOGRAPHY.body,
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 6,
    lineHeight: 20,
  },
});
