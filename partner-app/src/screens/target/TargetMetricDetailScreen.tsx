import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { AllRatingsModal } from "../../components/target/AllRatingsModal";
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
  const [allRatingsOpen, setAllRatingsOpen] = useState(false);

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

  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(
    metricId === "cancellations" || metricId === "rating" ? 0 : 0,
  );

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

  const isRating = metric.id === "rating";
  const isCancellations = metric.id === "cancellations";
  const isPeak = metric.id === "peak_unavailable";
  const isWeekend = metric.id === "weekend_unavailable";

  const tierWord =
    liveReport.activeThresholdTier === "gold"
      ? "gold"
      : liveReport.activeThresholdTier === "silver"
        ? "silver"
        : "bronze";

  let headlineText = metric.unitLabel;
  let statusBannerText = metric.statusBanner;
  const goldTargetText = metric.goldLimitLabel;
  const silverTargetText = metric.silverLimitLabel;
  const bronzeTargetText = metric.bronzeLimitLabel;
  let faqs = metric.faqs;

  if (isPeak) {
    headlineText = t("target.peakHeadline", {
      hours: formatHourNumber(metric.numericValue),
    });
    statusBannerText = metric.meetsActiveRank
      ? `Peak unavailable hours are under ${tierWord} rank limit`
      : t("target.peakOverLimit");
    faqs = [{ question: t("target.faqPeakQ"), answer: t("target.faqPeakA") }];
  } else if (isWeekend) {
    headlineText = t("target.weekendHeadline", {
      hours: formatHourNumber(metric.numericValue),
    });
    statusBannerText = metric.meetsActiveRank
      ? `Unavailable hours are under ${tierWord} rank limit`
      : t("target.weekendOverLimit");
    faqs = [{ question: t("target.faqWeekendQ"), answer: t("target.faqWeekendA") }];
  }

  return (
    <View style={styles.container}>
      <Header title="" showBack onBack={() => navigation.goBack()} />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ========== RATING DETAIL VIEW ========== */}
        {isRating ? (
          <>
            <View style={styles.heroCard}>
              {/* Recent Ratings Strip */}
              <View style={styles.ratingChipsRow}>
                {(liveReport.recentRatings.length > 0
                  ? liveReport.recentRatings
                  : [0]
                ).map((r, i) => {
                  if (liveReport.recentRatings.length === 0) {
                    return (
                      <Text key="empty" style={styles.emptyText}>
                        Abhi tak koi customer rating nahi aayi hai.
                      </Text>
                    );
                  }
                  const isGood = r >= 4;
                  return (
                    <View
                      key={`${i}-${r}`}
                      style={[
                        styles.ratingPill,
                        isGood ? styles.ratingPillGood : styles.ratingPillWarn,
                      ]}
                    >
                      <Text
                        style={[
                          styles.ratingPillText,
                          isGood ? styles.ratingPillTextGood : styles.ratingPillTextWarn,
                        ]}
                      >
                        {r}
                      </Text>
                    </View>
                  );
                })}
              </View>

              <Text style={styles.pendingRatingText}>
                {liveReport.pendingRatingsCount > 0
                  ? `${liveReport.pendingRatingsCount} rating jald hi a rahi hai`
                  : "All recent job ratings are up to date"}
              </Text>

              <TouchableOpacity
                onPress={() => setAllRatingsOpen(true)}
                activeOpacity={0.75}
                style={styles.allRatingsLink}
              >
                <Text style={styles.allRatingsLinkText}>Sari ratings dekhein</Text>
                <Ionicons name="arrow-forward" size={16} color="#0F172A" />
              </TouchableOpacity>
            </View>

            {/* Aur jaanein (3-Item FAQ Accordion) */}
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Aur jaanein</Text>
              {faqs.map((faq, idx) => {
                const expanded = openFaqIdx === idx;
                return (
                  <View
                    key={idx}
                    style={[styles.faqItem, idx === 0 && styles.faqItemFirst]}
                  >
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

            {/* Bottom Transparency Footer */}
            <View style={styles.transparencyCard}>
              <View style={styles.transparencyIconWrap}>
                <Ionicons name="ribbon" size={26} color="#94A3B8" />
              </View>
              <Text style={styles.transparencyTitle}>Imandar aur transparent rating</Text>
              <Text style={styles.transparencySub}>
                Repair Series aapki rating badha ya ghata nahi sakti. Keval grahak aapko
                rating de sakte hain
              </Text>
            </View>
          </>
        ) : (
          /* ========== CANCELLATIONS / PEAK / WEEKEND / REVISIT VIEW ========== */
          <>
            <View style={styles.heroCard}>
              <Text style={styles.heroHeadline}>{headlineText}</Text>
              <Text style={styles.heroSub}>{liveReport.cycleLabel}</Text>

              <View
                style={[
                  styles.statusCallout,
                  metric.meetsActiveRank
                    ? styles.statusCalloutGood
                    : styles.statusCalloutWarn,
                ]}
              >
                <Ionicons
                  name={
                    metric.meetsActiveRank
                      ? "thumbs-up-outline"
                      : "alert-circle-outline"
                  }
                  size={18}
                  color={metric.meetsActiveRank ? "#059669" : "#B45309"}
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
                      <Ionicons name="checkmark-circle" size={18} color="#059669" />
                      <Text style={styles.revisitTileVal}>
                        {Math.max(0, liveReport.completedInCycle - liveReport.revisitCount)} jobs
                      </Text>
                    </View>
                  </View>
                </View>
              ) : null}

              {/* Cancelled Jobs List / Date Breakdown */}
              {isCancellations ? (
                metric.items.length > 0 ? (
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
                        style={styles.cancelItemRow}
                      >
                        <View style={styles.cancelIconBox}>
                          <MaterialCommunityIcons
                            name="clipboard-remove-outline"
                            size={20}
                            color="#475569"
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.cancelDateText}>{item.title}</Text>
                          <Text style={styles.cancelSubText} numberOfLines={1}>
                            {item.subtitle}
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : (
                  <View style={styles.emptyCancelBox}>
                    <Ionicons name="checkmark-circle-outline" size={28} color="#059669" />
                    <Text style={styles.emptyCancelText}>
                      0 cancellations in this review cycle. Badhiya kaam!
                    </Text>
                  </View>
                )
              ) : metric.items.length > 0 ? (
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
              <Text style={styles.sectionTitle}>Rank targets</Text>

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

            {/* Aur jaanein FAQ Accordion */}
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Aur jaanein</Text>

              {faqs.map((faq, idx) => {
                const expanded = openFaqIdx === idx;
                return (
                  <View
                    key={idx}
                    style={[styles.faqItem, idx === 0 && styles.faqItemFirst]}
                  >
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
          </>
        )}
      </ScrollView>

      <AllRatingsModal
        visible={allRatingsOpen}
        reviews={liveReport.ratedReviews}
        onClose={() => setAllRatingsOpen(false)}
      />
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
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginTop: SPACING.md,
  },
  statusCalloutGood: {
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  statusCalloutWarn: {
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FDE68A",
  },
  statusCalloutText: { ...TYPOGRAPHY.body, fontSize: 13.5, color: "#0F172A", flex: 1 },
  ratingChipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  ratingPill: {
    minWidth: 36,
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  ratingPillGood: {
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#D1FAE5",
  },
  ratingPillWarn: {
    backgroundColor: "#FEF3C7",
    borderWidth: 1,
    borderColor: "#FDE68A",
  },
  ratingPillText: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  ratingPillTextGood: {
    color: "#047857",
  },
  ratingPillTextWarn: {
    color: "#B45309",
  },
  pendingRatingText: {
    fontSize: 13,
    color: "#64748B",
    marginTop: 14,
  },
  allRatingsLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  allRatingsLinkText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0F172A",
  },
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
  itemsList: { marginTop: SPACING.md },
  cancelItemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  cancelIconBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  cancelDateText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0F172A",
  },
  cancelSubText: {
    fontSize: 13,
    color: "#64748B",
    marginTop: 1,
  },
  emptyCancelBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  emptyCancelText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#334155",
    flex: 1,
  },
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
  faqItemFirst: {
    borderTopWidth: 0,
    paddingTop: 2,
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
  transparencyCard: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.lg,
  },
  transparencyIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  transparencyTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#64748B",
  },
  transparencySub: {
    fontSize: 13,
    lineHeight: 19,
    color: "#64748B",
    marginTop: 6,
  },
});
