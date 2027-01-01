import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { Button } from "../../components/common/Button";
import { useAuth } from "../../context/AuthContext";
import { useBookings } from "../../context/BookingContext";
import { useLanguage } from "../../context/LanguageContext";
import { getLanguageMeta, translateServerError } from "../../i18n";
import {
  BusySlotRecord,
  PARTNER_DAY_SLOTS,
  applyPartnerBreakRange,
  formatBookedWindowsSummary,
  formatDateKey,
  hasCustomerBookingInSlot,
  isDateInPast,
  isPeakSlotIndex,
  isSlotInPast,
  isWeekendDateKey,
  parseDateKey,
  subscribePartnerBusySlots,
  togglePartnerSlotAvailability,
} from "../../services/calendarService";
import {
  ANNUAL_BREAK_DAYS_QUOTA,
  RANK_LIMITS,
  computePartnerTargetReport,
  formatHourNumber,
  getAnnualBreakSummary,
  simulateSlotAdjustmentRankImpact,
} from "../../services/partnerMetrics";

const WEEK_HEADERS = ["S", "M", "T", "W", "T", "F", "S"];

interface PendingAdjustmentWarning {
  title: string;
  body: string;
  rankDropText: string | null;
  metricsSummary: string;
  onConfirm: () => Promise<void>;
}

export const CalendarScreen = ({ navigation }: any) => {
  const { partnerDoc } = useAuth();
  const { bookings, upcomingJobs, activeJobs } = useBookings();
  const { language, t } = useLanguage();
  const localeTag = getLanguageMeta(language).localeTag;

  const today = useMemo(() => new Date(), []);
  const todayKey = formatDateKey(today);

  const [viewMode, setViewMode] = useState<"month" | "slots">("month");
  const [cursorMonth, setCursorMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1),
  );
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [busySlotsByDate, setBusySlotsByDate] = useState<
    Record<string, Record<number, BusySlotRecord>>
  >({});
  const [togglingSlotIdx, setTogglingSlotIdx] = useState<number | null>(null);
  const [glossaryOpen, setGlossaryOpen] = useState(false);

  // Break application modal state
  const [breakModalVisible, setBreakModalVisible] = useState(false);
  const [breakDaysCount, setBreakDaysCount] = useState(1);
  const [breakReason, setBreakReason] = useState("Personal Leave / Rest");
  const [applyingBreak, setApplyingBreak] = useState(false);

  // Rank warning modal state before marking peak/weekend unavailable
  const [pendingWarning, setPendingWarning] = useState<PendingAdjustmentWarning | null>(null);
  const [confirmingWarning, setConfirmingWarning] = useState(false);

  // History modal state
  const [historyVisible, setHistoryVisible] = useState(false);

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

  // Scheduled bookings keyed by YYYY-MM-DD
  const bookedDatesSet = useMemo(() => {
    const set = new Set<string>();
    for (const b of [...upcomingJobs, ...activeJobs]) {
      const dk = String(b.scheduledSlotDate || b.date || b.scheduledDate || "").trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(dk)) set.add(dk);
    }
    return set;
  }, [upcomingJobs, activeJobs]);

  const calendarDays = useMemo(() => {
    const year = cursorMonth.getFullYear();
    const month = cursorMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ key: string; day: number; inMonth: boolean }> = [];

    for (let i = 0; i < firstWeekday; i += 1) {
      const d = new Date(year, month, i - firstWeekday + 1);
      cells.push({ key: formatDateKey(d), day: d.getDate(), inMonth: false });
    }
    for (let d = 1; d <= totalDays; d += 1) {
      const dateObj = new Date(year, month, d);
      cells.push({ key: formatDateKey(dateObj), day: d, inMonth: true });
    }
    while (cells.length % 7 !== 0) {
      const last = parseDateKey(cells[cells.length - 1].key);
      const next = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);
      cells.push({ key: formatDateKey(next), day: next.getDate(), inMonth: false });
    }
    return cells;
  }, [cursorMonth]);

  // 7-day rolling strip around selected date for quick switching inside Day Slots view
  const rollingStripDates = useMemo(() => {
    const sel = parseDateKey(selectedDateKey);
    const list: Array<{ key: string; weekday: string; dayNum: number }> = [];
    for (let offset = -1; offset <= 5; offset += 1) {
      const d = new Date(sel.getFullYear(), sel.getMonth(), sel.getDate() + offset);
      list.push({
        key: formatDateKey(d),
        weekday: d.toLocaleDateString(localeTag, { weekday: "short" }).toUpperCase(),
        dayNum: d.getDate(),
      });
    }
    return list;
  }, [selectedDateKey, localeTag]);

  const monthTitle = cursorMonth.toLocaleDateString(localeTag, {
    month: "long",
    year: "numeric",
  });

  const selectedDateObj = parseDateKey(selectedDateKey);
  const selectedDayHeading = selectedDateObj.toLocaleDateString(localeTag, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });

  const daySlotRecords = busySlotsByDate[selectedDateKey] || {};
  const availableHoursCount = PARTNER_DAY_SLOTS.filter(
    (s) => !daySlotRecords[s.slotIndex],
  ).length;
  const selectedDateIsWeekend = isWeekendDateKey(selectedDateKey);
  const selectedDateIsPast = isDateInPast(selectedDateKey);

  // Compute marked unavailable dates for History & Break Quota
  const unavailableHistory = useMemo(() => {
    const rows: Array<{ dateKey: string; blockedHours: number; reason: string }> = [];
    for (const [dk, slots] of Object.entries(busySlotsByDate)) {
      const selfBlocked = Object.values(slots).filter((r) => !hasCustomerBookingInSlot(r));
      if (selfBlocked.length === 0) continue;
      rows.push({
        dateKey: dk,
        blockedHours: selfBlocked.length,
        reason: selfBlocked[0]?.reason || t("common.unavailable"),
      });
    }
    return rows.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [busySlotsByDate, t]);

  const annualBreakSummary = useMemo(
    () => getAnnualBreakSummary(busySlotsByDate, partnerDoc),
    [busySlotsByDate, partnerDoc],
  );
  const breakDaysUsed = annualBreakSummary.used;
  const breakDaysRemaining = annualBreakSummary.remaining;

  const commitSlotToggle = async (slotIndex: number, currentlyAvailable: boolean) => {
    if (!partnerDoc?.id) return;
    setTogglingSlotIdx(slotIndex);
    const res = await togglePartnerSlotAvailability({
      partnerId: partnerDoc.id,
      dateKey: selectedDateKey,
      slotIndex,
      makeAvailable: !currentlyAvailable,
    });
    setTogglingSlotIdx(null);
    if (!res.ok && res.error) {
      Alert.alert(t("common.error"), translateServerError(language, res.error));
    }
  };

  const handleToggleSlot = async (slotIndex: number, currentlyAvailable: boolean) => {
    if (!partnerDoc?.id || togglingSlotIdx !== null) return;

    // 1. Strict past date/time guard
    if (isSlotInPast(selectedDateKey, slotIndex)) {
      Alert.alert(t("common.error"), t("calendar.pastSlotError"));
      return;
    }

    const makingUnavailable = currentlyAvailable;
    const isPeak = isPeakSlotIndex(slotIndex);
    const isWeekend = isWeekendDateKey(selectedDateKey);

    // 2. If marking a future peak-hour or weekend slot unavailable, warn partner about rank impact first
    if (makingUnavailable && (isPeak || isWeekend)) {
      const sim = simulateSlotAdjustmentRankImpact({
        partnerDoc,
        bookings,
        busySlotsByDate,
        proposedChanges: [{ dateKey: selectedDateKey, slotIndex, makeUnavailable: true }],
      });
      const added = isWeekend ? sim.addedWeekendHours || 1 : sim.addedPeakHours || 1;
      const slotTypeLabel = isWeekend ? t("calendar.weekendSlotTag") : t("calendar.peakSlotTag");

      setPendingWarning({
        title: t("calendar.peakWarningTitle"),
        body: t("calendar.peakWarningBody", {
          slotType: slotTypeLabel,
          added: formatHourNumber(added),
        }),
        rankDropText: sim.dropsRank
          ? t("calendar.peakWarningRankDrop", {
              fromRank: sim.rankBefore,
              toRank: sim.rankAfter,
            })
          : null,
        metricsSummary: t("calendar.peakWarningMetrics", {
          peakNext: formatHourNumber(sim.peakHoursAfter),
          weekendNext: formatHourNumber(sim.weekendHoursAfter),
        }),
        onConfirm: () => commitSlotToggle(slotIndex, currentlyAvailable),
      });
      return;
    }

    await commitSlotToggle(slotIndex, currentlyAvailable);
  };

  const handleJumpToday = () => {
    setCursorMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedDateKey(todayKey);
  };

  const handleOpenBreakModal = () => {
    if (isDateInPast(selectedDateKey)) {
      Alert.alert(t("calendar.applyBreakTitle"), t("calendar.applyBreakPastBlocked"));
      setSelectedDateKey(todayKey);
      return;
    }
    setBreakModalVisible(true);
  };

  const executeBreakApply = async (startKey: string, endKey: string) => {
    if (!partnerDoc?.id) return;
    setApplyingBreak(true);
    const res = await applyPartnerBreakRange({
      partnerId: partnerDoc.id,
      startDateKey: startKey,
      endDateKey: endKey,
      reason: breakReason,
    });
    setApplyingBreak(false);
    if (!res.ok) {
      Alert.alert(t("common.error"), translateServerError(language, res.error));
      return;
    }
    setBreakModalVisible(false);
    Alert.alert(
      t("calendar.applyBreakTitle"),
      `${res.daysMarked} day(s) marked unavailable starting ${startKey}.${
        res.skippedBookedSlots > 0
          ? ` ${res.skippedBookedSlots} booked slot(s) preserved.`
          : ""
      }`,
    );
  };

  const handleConfirmBreak = async () => {
    if (!partnerDoc?.id) return;
    if (isDateInPast(selectedDateKey)) {
      Alert.alert(t("common.error"), t("calendar.applyBreakPastBlocked"));
      return;
    }
    const start = parseDateKey(selectedDateKey);
    const end = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + Math.max(0, breakDaysCount - 1),
    );
    const endKey = formatDateKey(end);

    // Only warn about rank impact if this break exceeds the partner's 75 annual rank-protected break days
    const willExceedQuota = breakDaysUsed + breakDaysCount > ANNUAL_BREAK_DAYS_QUOTA;
    if (!willExceedQuota) {
      await executeBreakApply(selectedDateKey, endKey);
      return;
    }

    const proposedChanges: Array<{ dateKey: string; slotIndex: number; makeUnavailable: boolean }> = [];
    for (let i = 0; i < breakDaysCount; i += 1) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const dk = formatDateKey(d);
      for (const s of PARTNER_DAY_SLOTS) {
        if (isSlotInPast(dk, s.slotIndex)) continue;
        proposedChanges.push({ dateKey: dk, slotIndex: s.slotIndex, makeUnavailable: true });
      }
    }

    const sim = simulateSlotAdjustmentRankImpact({
      partnerDoc,
      bookings,
      busySlotsByDate,
      proposedChanges,
    });

    if (sim.addedPeakHours > 0 || sim.addedWeekendHours > 0) {
      setBreakModalVisible(false);
      setPendingWarning({
        title: "Annual Break Quota Exceeded",
        body: `Aap apne ${ANNUAL_BREAK_DAYS_QUOTA} yearly rank-protected break days se zyada le rahe hain. Extra days peak/weekend unavailable hours mein count honge.`,
        rankDropText: sim.dropsRank
          ? t("calendar.peakWarningRankDrop", {
              fromRank: sim.rankBefore,
              toRank: sim.rankAfter,
            })
          : null,
        metricsSummary: t("calendar.peakWarningMetrics", {
          peakNext: formatHourNumber(sim.peakHoursAfter),
          weekendNext: formatHourNumber(sim.weekendHoursAfter),
        }),
        onConfirm: () => executeBreakApply(selectedDateKey, endKey),
      });
      return;
    }

    await executeBreakApply(selectedDateKey, endKey);
  };

  return (
    <View style={styles.container}>
      <Header
        title={t("calendar.title")}
        subtitle={t("calendar.subtitle")}
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          <TouchableOpacity onPress={handleJumpToday} style={styles.todayBtn} activeOpacity={0.75}>
            <Text style={styles.todayBtnText}>{t("common.today")}</Text>
          </TouchableOpacity>
        }
      />

      {/* Live Rank & Peak/Weekend Thresholds Summary */}
      <View style={styles.rankImpactBanner}>
        <View style={styles.rankBannerTop}>
          <View style={styles.rankBadgePill}>
            <MaterialCommunityIcons name="medal-outline" size={16} color={COLORS.primaryDark} />
            <Text style={styles.rankBadgeText}>
              {t("calendar.rankStatusValue", { rank: targetReport.currentRank })}
            </Text>
          </View>
          <TouchableOpacity onPress={() => navigation.navigate("Target")} activeOpacity={0.75}>
            <Text style={styles.rankViewLink}>{t("home.viewTargets")} →</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.rankMetersRow}>
          <View style={styles.rankMeterCol}>
            <Text style={styles.rankMeterLabel}>{t("calendar.peakMetricLabel")}</Text>
            <Text style={styles.rankMeterVal}>
              {formatHourNumber(targetReport.peakUnavailableHours)}h{" "}
              <Text style={styles.rankMeterSub}>
                ({targetReport.peakTier})
              </Text>
            </Text>
            <Text style={styles.rankMeterLimits}>
              {t("calendar.rankLimitsHint", {
                gold: RANK_LIMITS.weekdayPeak.gold,
                silver: RANK_LIMITS.weekdayPeak.silver,
                bronze: RANK_LIMITS.weekdayPeak.bronze,
              })}
            </Text>
          </View>
          <View style={styles.rankMeterDivider} />
          <View style={styles.rankMeterCol}>
            <Text style={styles.rankMeterLabel}>{t("calendar.weekendMetricLabel")}</Text>
            <Text style={styles.rankMeterVal}>
              {formatHourNumber(targetReport.weekendUnavailableHours)}h{" "}
              <Text style={styles.rankMeterSub}>
                ({targetReport.weekendTier})
              </Text>
            </Text>
            <Text style={styles.rankMeterLimits}>
              {t("calendar.rankLimitsHint", {
                gold: RANK_LIMITS.weekend.gold,
                silver: RANK_LIMITS.weekend.silver,
                bronze: RANK_LIMITS.weekend.bronze,
              })}
            </Text>
          </View>
        </View>
      </View>

      {/* Mode Switcher */}
      <View style={styles.modeSwitchContainer}>
        <TouchableOpacity
          onPress={() => setViewMode("month")}
          style={[styles.modeTab, viewMode === "month" && styles.modeTabActive]}
        >
          <Text style={[styles.modeTabText, viewMode === "month" && styles.modeTabTextActive]}>
            {t("calendar.monthView")}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setViewMode("slots")}
          style={[styles.modeTab, viewMode === "slots" && styles.modeTabActive]}
        >
          <Text style={[styles.modeTabText, viewMode === "slots" && styles.modeTabTextActive]}>
            {t("calendar.hourlySlots", { day: selectedDayHeading.split(",")[0] })}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {viewMode === "month" ? (
          <>
            {/* Month Grid Card */}
            <View style={styles.calendarCard}>
              <View style={styles.monthHeader}>
                <TouchableOpacity
                  onPress={() =>
                    setCursorMonth(
                      new Date(cursorMonth.getFullYear(), cursorMonth.getMonth() - 1, 1),
                    )
                  }
                  style={styles.monthNavBtn}
                >
                  <Ionicons name="chevron-back" size={18} color={COLORS.text} />
                </TouchableOpacity>
                <Text style={styles.monthTitle}>{monthTitle}</Text>
                <TouchableOpacity
                  onPress={() =>
                    setCursorMonth(
                      new Date(cursorMonth.getFullYear(), cursorMonth.getMonth() + 1, 1),
                    )
                  }
                  style={styles.monthNavBtn}
                >
                  <Ionicons name="chevron-forward" size={18} color={COLORS.text} />
                </TouchableOpacity>
              </View>

              <View style={styles.weekHeaderRow}>
                {WEEK_HEADERS.map((w, i) => (
                  <Text key={i} style={styles.weekHeaderCell}>
                    {w}
                  </Text>
                ))}
              </View>

              <View style={styles.daysGrid}>
                {calendarDays.map((cell) => {
                  const slotsForDay = busySlotsByDate[cell.key] || {};
                  const blockedCount = Object.values(slotsForDay).filter(
                    (s) => !hasCustomerBookingInSlot(s),
                  ).length;
                  const isUnavailableDay = blockedCount >= 5;
                  const isSelected = cell.key === selectedDateKey;
                  const isToday = cell.key === todayKey;
                  const isPastCell = isDateInPast(cell.key);
                  const hasJob = bookedDatesSet.has(cell.key);

                  return (
                    <TouchableOpacity
                      key={cell.key}
                      onPress={() => {
                        setSelectedDateKey(cell.key);
                        setViewMode("slots");
                      }}
                      activeOpacity={0.75}
                      style={[
                        styles.dayCell,
                        isSelected && styles.dayCellSelected,
                        !isSelected && isToday && styles.dayCellToday,
                        isPastCell && !isSelected && styles.dayCellPast,
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayNumber,
                          (!cell.inMonth || isPastCell) && styles.dayNumberMuted,
                          isSelected && styles.dayNumberSelected,
                        ]}
                      >
                        {cell.day}
                      </Text>
                      <Ionicons
                        name={isPastCell ? "lock-closed-outline" : isUnavailableDay ? "close" : "checkmark"}
                        size={11}
                        color={
                          !cell.inMonth || isPastCell
                            ? COLORS.textMuted
                            : isUnavailableDay
                              ? COLORS.dangerDark
                              : COLORS.successDark
                        }
                      />
                      {hasJob ? <View style={styles.jobDot} /> : null}
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Expandable Glossary */}
              <TouchableOpacity
                onPress={() => setGlossaryOpen((o) => !o)}
                style={styles.glossaryToggle}
              >
                <Text style={styles.glossaryTitle}>{t("calendar.glossary")}</Text>
                <Ionicons
                  name={glossaryOpen ? "chevron-up" : "chevron-down"}
                  size={18}
                  color={COLORS.textSecondary}
                />
              </TouchableOpacity>
              {glossaryOpen ? (
                <View style={styles.glossaryBody}>
                  <View style={styles.glossaryRow}>
                    <Ionicons name="checkmark" size={14} color={COLORS.successDark} />
                    <Text style={styles.glossaryText}>{t("calendar.glossaryAvailable")}</Text>
                  </View>
                  <View style={styles.glossaryRow}>
                    <Ionicons name="close" size={14} color={COLORS.dangerDark} />
                    <Text style={styles.glossaryText}>{t("calendar.glossaryUnavailable")}</Text>
                  </View>
                  <View style={styles.glossaryRow}>
                    <Ionicons name="lock-closed-outline" size={13} color={COLORS.textMuted} />
                    <Text style={styles.glossaryText}>{t("calendar.pastLocked")}</Text>
                  </View>
                  <View style={styles.glossaryRow}>
                    <View style={[styles.jobDot, { position: "relative", top: 0, right: 0 }]} />
                    <Text style={styles.glossaryText}>{t("calendar.glossaryBooked")}</Text>
                  </View>
                </View>
              ) : null}
            </View>

            {/* Break Days Footer Card */}
            <View style={styles.breakCard}>
              <Text style={styles.breakCardLabel}>
                Break Days Left: {breakDaysRemaining} / {ANNUAL_BREAK_DAYS_QUOTA} (This Year)
              </Text>
              <Text style={styles.breakDaysCount}>{breakDaysRemaining}</Text>
              <Text style={styles.breakDaysSub}>
                Break lene par aapki rank par koi asar nahi padega ({ANNUAL_BREAK_DAYS_QUOTA} days/year).
              </Text>

              <View style={styles.breakActionsRow}>
                <Button
                  title={t("calendar.applyBreak")}
                  onPress={handleOpenBreakModal}
                  variant="primary"
                  size="md"
                  style={{ flex: 1.4 }}
                />
                <Button
                  title={t("calendar.viewHistory")}
                  onPress={() => setHistoryVisible(true)}
                  variant="outline"
                  size="md"
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </>
        ) : (
          /* Hourly Slot Editor View */
          <View style={styles.slotsContainer}>
            {/* Horizontal 7-Day Date Strip */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.dateStripScroll}
            >
              {rollingStripDates.map((d) => {
                const selected = d.key === selectedDateKey;
                const dBusy = Object.values(busySlotsByDate[d.key] || {}).filter(
                  (r) => !hasCustomerBookingInSlot(r),
                ).length;
                const dPast = isDateInPast(d.key);
                return (
                  <TouchableOpacity
                    key={d.key}
                    onPress={() => setSelectedDateKey(d.key)}
                    style={[
                      styles.stripChip,
                      selected && styles.stripChipSelected,
                      dPast && !selected && { opacity: 0.6 },
                    ]}
                    activeOpacity={0.78}
                  >
                    <Text style={[styles.stripWeekday, selected && styles.stripTextSelected]}>
                      {d.weekday}
                    </Text>
                    <Text style={[styles.stripDayNum, selected && styles.stripTextSelected]}>
                      {d.dayNum}
                    </Text>
                    <Ionicons
                      name={dPast ? "lock-closed-outline" : dBusy >= 5 ? "close" : "checkmark"}
                      size={11}
                      color={dPast ? COLORS.textMuted : dBusy >= 5 ? COLORS.dangerDark : COLORS.successDark}
                    />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.daySummaryHeader}>
              <Text style={styles.dayHeadingText}>{selectedDayHeading}</Text>
              <Text style={styles.dayHoursSub}>
                {selectedDateIsPast
                  ? t("calendar.pastLocked")
                  : t("calendar.hoursAvailableSummary", {
                      available: availableHoursCount,
                      total: PARTNER_DAY_SLOTS.length,
                    })}
              </Text>
            </View>

            <View style={styles.slotsList}>
              {PARTNER_DAY_SLOTS.map((slot) => {
                const record = daySlotRecords[slot.slotIndex];
                const isBooked = hasCustomerBookingInSlot(record);
                const windowSummary = formatBookedWindowsSummary(record);
                const isPast = isSlotInPast(selectedDateKey, slot.slotIndex);
                const isAvailable = !record;
                const isUpdating = togglingSlotIdx === slot.slotIndex;
                const isDisabled = isBooked || isPast;

                return (
                  <View
                    key={slot.slotIndex}
                    style={[styles.slotRowCard, isPast && styles.slotRowCardDisabled]}
                  >
                    <View style={{ flex: 1 }}>
                      {selectedDateIsWeekend ? (
                        <View style={styles.peakTagRow}>
                          <Ionicons name="calendar-outline" size={11} color="#B45309" />
                          <Text style={[styles.peakTagText, { color: "#B45309" }]}>
                            {t("calendar.weekendSlotTag")}
                          </Text>
                        </View>
                      ) : slot.isPeak ? (
                        <View style={styles.peakTagRow}>
                          <Ionicons name="flash" size={11} color={COLORS.primaryDark} />
                          <Text style={styles.peakTagText}>{t("calendar.peakSlotTag")}</Text>
                        </View>
                      ) : null}
                      <Text
                        style={[
                          styles.slotTimeText,
                          isPast && { color: COLORS.textSecondary },
                        ]}
                      >
                        {slot.label}
                      </Text>
                      {isPast ? (
                        <View style={styles.lockedMetaRow}>
                          <Ionicons name="lock-closed" size={11} color={COLORS.textMuted} />
                          <Text style={styles.pastTagText}>{t("calendar.pastLocked")}</Text>
                        </View>
                      ) : isBooked ? (
                        <Text style={styles.bookedTagText}>
                          {t("calendar.bookedLocked")}
                          {windowSummary ? ` (${windowSummary})` : ""}
                        </Text>
                      ) : null}
                    </View>

                    {isUpdating ? (
                      <ActivityIndicator size="small" color={COLORS.primary} />
                    ) : (
                      <Switch
                        value={isAvailable}
                        disabled={isDisabled}
                        onValueChange={() => void handleToggleSlot(slot.slotIndex, isAvailable)}
                        trackColor={{
                          false: COLORS.border,
                          true: isPast ? "#CBD5E1" : "#A7F3D0",
                        }}
                        thumbColor={
                          isPast ? "#94A3B8" : isAvailable ? COLORS.successDark : "#94A3B8"
                        }
                      />
                    )}
                  </View>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Peak / Weekend Rank Warning Modal */}
      <Modal
        visible={Boolean(pendingWarning)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!confirmingWarning) setPendingWarning(null);
        }}
      >
        <View style={styles.modalOverlayCenter}>
          <View style={styles.warningCard}>
            <View style={styles.warningIconCircle}>
              <Ionicons name="warning" size={28} color={COLORS.warningDark} />
            </View>
            <Text style={styles.warningTitle}>{pendingWarning?.title}</Text>
            <Text style={styles.warningBody}>{pendingWarning?.body}</Text>

            {pendingWarning?.rankDropText ? (
              <View style={styles.rankDropPill}>
                <Ionicons name="trending-down" size={16} color={COLORS.dangerDark} />
                <Text style={styles.rankDropPillText}>{pendingWarning.rankDropText}</Text>
              </View>
            ) : null}

            <View style={styles.warningLimitsBox}>
              <Text style={styles.warningLimitsText}>{pendingWarning?.metricsSummary}</Text>
            </View>

            <View style={styles.warningActions}>
              <Button
                title={t("calendar.keepAvailableBtn")}
                variant="primary"
                size="md"
                disabled={confirmingWarning}
                onPress={() => setPendingWarning(null)}
              />
              <Button
                title={t("calendar.confirmUnavailableBtn")}
                variant="outline"
                size="md"
                loading={confirmingWarning}
                onPress={async () => {
                  if (!pendingWarning) return;
                  setConfirmingWarning(true);
                  await pendingWarning.onConfirm();
                  setConfirmingWarning(false);
                  setPendingWarning(null);
                }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Apply for Break Modal */}
      <Modal
        visible={breakModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setBreakModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t("calendar.applyBreakTitle")}</Text>
              <TouchableOpacity onPress={() => setBreakModalVisible(false)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSub}>
              {selectedDayHeading} ({selectedDateKey})
            </Text>

            <View style={styles.durationRow}>
              {[1, 2, 3, 5].map((days) => (
                <TouchableOpacity
                  key={days}
                  onPress={() => setBreakDaysCount(days)}
                  style={[
                    styles.durationChip,
                    breakDaysCount === days && styles.durationChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.durationChipText,
                      breakDaysCount === days && styles.durationChipTextActive,
                    ]}
                  >
                    {days} {days === 1 ? "Day" : "Days"}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TextInput
              value={breakReason}
              onChangeText={setBreakReason}
              placeholder="Personal leave / rest"
              style={styles.reasonInput}
            />

            <Button
              title={applyingBreak ? t("common.loading") : t("calendar.confirmUnavailableBtn")}
              loading={applyingBreak}
              onPress={handleConfirmBreak}
              variant="primary"
              size="lg"
              style={{ marginTop: SPACING.sm }}
            />
          </View>
        </View>
      </Modal>

      {/* Unavailability / Break History Modal */}
      <Modal
        visible={historyVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setHistoryVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: "75%" }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t("calendar.viewHistory")}</Text>
              <TouchableOpacity onPress={() => setHistoryVisible(false)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <ScrollView>
              {unavailableHistory.length > 0 ? (
                unavailableHistory.map((row) => (
                  <TouchableOpacity
                    key={row.dateKey}
                    onPress={() => {
                      setSelectedDateKey(row.dateKey);
                      setHistoryVisible(false);
                      setViewMode("slots");
                    }}
                    style={styles.historyRow}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.historyDate}>{row.dateKey}</Text>
                      <Text style={styles.historyReason}>{row.reason}</Text>
                    </View>
                    <Text style={styles.historyHours}>
                      {row.blockedHours} {t("common.hours")}
                    </Text>
                  </TouchableOpacity>
                ))
              ) : (
                <Text style={styles.emptyHistoryText}>—</Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  todayBtn: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingHorizontal: 12,
    paddingVertical: 5,
    backgroundColor: COLORS.card,
  },
  todayBtnText: { fontSize: 12, fontWeight: "700", color: COLORS.text },
  rankImpactBanner: {
    marginHorizontal: SPACING.md,
    marginTop: SPACING.sm,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rankBannerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: SPACING.xs,
  },
  rankBadgePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  rankBadgeText: { fontSize: 12, fontWeight: "800", color: COLORS.primaryDark },
  rankViewLink: { fontSize: 12, fontWeight: "700", color: COLORS.primary },
  rankMetersRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
  },
  rankMeterCol: { flex: 1 },
  rankMeterDivider: {
    width: 1,
    height: 36,
    backgroundColor: COLORS.borderLight,
    marginHorizontal: SPACING.sm,
  },
  rankMeterLabel: { fontSize: 11, color: COLORS.textSecondary, fontWeight: "600" },
  rankMeterVal: { fontSize: 15, fontWeight: "800", color: COLORS.text, marginTop: 1 },
  rankMeterSub: { fontSize: 11, fontWeight: "700", color: COLORS.primaryDark },
  rankMeterLimits: { fontSize: 10, color: COLORS.textMuted, marginTop: 2 },
  modeSwitchContainer: {
    flexDirection: "row",
    backgroundColor: COLORS.backgroundSecondary,
    marginHorizontal: SPACING.md,
    marginTop: SPACING.sm,
    borderRadius: RADIUS.lg,
    padding: 4,
  },
  modeTab: {
    flex: 1,
    paddingVertical: SPACING.sm,
    alignItems: "center",
    borderRadius: RADIUS.md,
  },
  modeTabActive: {
    backgroundColor: COLORS.card,
    elevation: 2,
  },
  modeTabText: { ...TYPOGRAPHY.small, fontWeight: "600", color: COLORS.textSecondary },
  modeTabTextActive: { color: COLORS.primaryDark, fontWeight: "700" },
  scrollContent: { padding: SPACING.md, paddingBottom: SPACING.xxxl, gap: SPACING.md },
  calendarCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  monthHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: SPACING.md,
  },
  monthNavBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.backgroundSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  monthTitle: { ...TYPOGRAPHY.h3, fontSize: 16, color: COLORS.text },
  weekHeaderRow: { flexDirection: "row", marginBottom: SPACING.xs },
  weekHeaderCell: {
    width: "14.28%",
    textAlign: "center",
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.textSecondary,
  },
  daysGrid: { flexDirection: "row", flexWrap: "wrap" },
  dayCell: {
    width: "14.28%",
    aspectRatio: 0.9,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: RADIUS.md,
    gap: 2,
    position: "relative",
  },
  dayCellSelected: {
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  dayCellToday: { borderWidth: 1, borderColor: COLORS.borderActive },
  dayCellPast: { opacity: 0.55 },
  dayNumber: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.text },
  dayNumberMuted: { color: COLORS.textMuted },
  dayNumberSelected: { color: COLORS.primaryDark },
  jobDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: COLORS.primary,
    position: "absolute",
    top: 4,
    right: 6,
  },
  glossaryToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: SPACING.md,
    marginTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  glossaryTitle: { ...TYPOGRAPHY.bodyBold, fontSize: 14, color: COLORS.text },
  glossaryBody: { gap: 6, marginTop: SPACING.sm },
  glossaryRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  glossaryText: { ...TYPOGRAPHY.small, color: COLORS.textSecondary, flex: 1 },
  breakCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  breakCardLabel: { ...TYPOGRAPHY.bodyBold, fontSize: 15, color: COLORS.text },
  breakDaysCount: { ...TYPOGRAPHY.h1, fontSize: 28, color: COLORS.text, marginTop: 4 },
  breakDaysSub: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, marginBottom: SPACING.md },
  breakActionsRow: { flexDirection: "row", gap: SPACING.sm },
  slotsContainer: { gap: SPACING.md },
  dateStripScroll: { gap: 8, paddingVertical: 2 },
  stripChip: {
    width: 58,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    gap: 2,
  },
  stripChipSelected: { backgroundColor: COLORS.primaryLight, borderColor: COLORS.primary },
  stripWeekday: { fontSize: 10, fontWeight: "700", color: COLORS.textSecondary },
  stripDayNum: { ...TYPOGRAPHY.h3, fontSize: 16, color: COLORS.text },
  stripTextSelected: { color: COLORS.primaryDark },
  daySummaryHeader: { paddingHorizontal: 2 },
  dayHeadingText: { ...TYPOGRAPHY.h2, fontSize: 18, color: COLORS.text },
  dayHoursSub: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, marginTop: 2 },
  slotsList: { gap: SPACING.sm },
  slotRowCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  slotRowCardDisabled: {
    backgroundColor: COLORS.backgroundSecondary,
    opacity: 0.7,
  },
  peakTagRow: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 3 },
  peakTagText: {
    fontSize: 10,
    fontWeight: "800",
    color: COLORS.primaryDark,
    letterSpacing: 0.6,
  },
  slotTimeText: { ...TYPOGRAPHY.bodyBold, fontSize: 14, color: COLORS.text },
  bookedTagText: { ...TYPOGRAPHY.small, color: COLORS.primaryDark, marginTop: 2 },
  lockedMetaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 },
  pastTagText: { fontSize: 11, fontWeight: "600", color: COLORS.textMuted },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  modalOverlayCenter: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    padding: SPACING.lg,
  },
  warningCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  warningIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.warningLight,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  warningTitle: {
    ...TYPOGRAPHY.h3,
    fontSize: 18,
    color: COLORS.text,
    textAlign: "center",
  },
  warningBody: {
    ...TYPOGRAPHY.body,
    fontSize: 13.5,
    color: COLORS.textSecondary,
    textAlign: "center",
    lineHeight: 20,
  },
  rankDropPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: COLORS.dangerLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
  },
  rankDropPillText: {
    fontSize: 12.5,
    fontWeight: "800",
    color: COLORS.dangerDark,
  },
  warningLimitsBox: {
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  warningLimitsText: {
    ...TYPOGRAPHY.small,
    fontSize: 12,
    color: COLORS.text,
    lineHeight: 18,
  },
  warningActions: {
    gap: SPACING.xs,
    marginTop: SPACING.xs,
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
  },
  modalTitle: { ...TYPOGRAPHY.h3, fontSize: 18, color: COLORS.text },
  modalSub: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary },
  durationRow: { flexDirection: "row", gap: 8 },
  durationChip: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
  },
  durationChipActive: { backgroundColor: COLORS.primaryLight, borderColor: COLORS.primary },
  durationChipText: { ...TYPOGRAPHY.small, fontWeight: "700", color: COLORS.textSecondary },
  durationChipTextActive: { color: COLORS.primaryDark },
  reasonInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    color: COLORS.text,
    fontSize: 14,
  },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  historyDate: { ...TYPOGRAPHY.bodyBold, fontSize: 14, color: COLORS.text },
  historyReason: { ...TYPOGRAPHY.small, color: COLORS.textSecondary },
  historyHours: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.dangerDark },
  emptyHistoryText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textAlign: "center",
    paddingVertical: SPACING.xl,
  },
});
