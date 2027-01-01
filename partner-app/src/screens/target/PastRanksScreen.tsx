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
import { useAuth } from "../../context/AuthContext";
import { useBookings } from "../../context/BookingContext";
import {
  BusySlotRecord,
  subscribePartnerBusySlots,
} from "../../services/calendarService";
import {
  PartnerRankTier,
  PastRankCycleItem,
  computePartnerTargetReport,
  formatHourNumber,
} from "../../services/partnerMetrics";

function RankBadgeIcon({ rank, size = 40 }: { rank: PartnerRankTier; size?: number }) {
  if (rank === "Gold") {
    return (
      <View
        style={[
          styles.badgeCircle,
          { width: size, height: size, borderRadius: size / 2, backgroundColor: "#FEF9C3" },
        ]}
      >
        <MaterialCommunityIcons name="hexagon" size={size * 0.62} color="#CA8A04" />
      </View>
    );
  }
  if (rank === "Silver") {
    return (
      <View
        style={[
          styles.badgeCircle,
          { width: size, height: size, borderRadius: size / 2, backgroundColor: "#F1F5F9" },
        ]}
      >
        <MaterialCommunityIcons name="shield" size={size * 0.6} color="#64748B" />
      </View>
    );
  }
  if (rank === "Bronze") {
    return (
      <View
        style={[
          styles.badgeCircle,
          { width: size, height: size, borderRadius: size / 2, backgroundColor: "#FDE7DD" },
        ]}
      >
        <Ionicons name="disc" size={size * 0.62} color="#C45508" />
      </View>
    );
  }
  return (
    <View
      style={[
        styles.badgeCircle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: "#E2E8F0" },
      ]}
    >
      <Ionicons name="ribbon-outline" size={size * 0.56} color="#475569" />
    </View>
  );
}

export const PastRanksScreen = ({ navigation }: any) => {
  const { partnerDoc } = useAuth();
  const { bookings } = useBookings();
  const [busySlotsByDate, setBusySlotsByDate] = useState<
    Record<string, Record<number, BusySlotRecord>>
  >({});
  const [selectedCycle, setSelectedCycle] = useState<PastRankCycleItem | null>(null);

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

  return (
    <View style={styles.container}>
      <Header title="" showBack onBack={() => navigation.goBack()} />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Section: ab tak mili hui ranks */}
        <Text style={styles.mainHeading}>ab tak mili hui ranks</Text>

        <View style={styles.summaryRow}>
          {[
            { rank: "Bronze" as PartnerRankTier, count: report.lifetimeRankCounts.bronze },
            { rank: "Silver" as PartnerRankTier, count: report.lifetimeRankCounts.silver },
            { rank: "Gold" as PartnerRankTier, count: report.lifetimeRankCounts.gold },
          ].map((item) => (
            <View key={item.rank} style={styles.summaryCol}>
              <RankBadgeIcon rank={item.rank} size={52} />
              <Text style={styles.summaryCount}>{item.count}</Text>
              <Text style={styles.summaryLabel}>{item.rank}</Text>
            </View>
          ))}
        </View>

        <View style={styles.sectionDivider} />

        {/* History Section: Pichali rank */}
        <Text style={styles.historyHeading}>Pichali rank</Text>

        <View style={styles.historyList}>
          {report.pastRanks.map((item, idx) => (
            <TouchableOpacity
              key={item.id}
              activeOpacity={0.75}
              onPress={() => setSelectedCycle(item)}
              style={[styles.historyRow, idx > 0 && styles.historyRowBorder]}
            >
              <RankBadgeIcon rank={item.rank} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={styles.historyRankTitle}>{item.rank}</Text>
                <Text style={styles.historyPeriod}>{item.periodLabel}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      {/* Cycle Summary Breakdown Modal */}
      <Modal
        visible={Boolean(selectedCycle)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedCycle(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                {selectedCycle ? <RankBadgeIcon rank={selectedCycle.rank} size={38} /> : null}
                <View>
                  <Text style={styles.modalTitle}>
                    {selectedCycle?.rank} Rank
                  </Text>
                  <Text style={styles.modalSub}>{selectedCycle?.periodLabel}</Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => setSelectedCycle(null)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.breakdownList}>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Rating</Text>
                <Text style={styles.breakdownValue}>
                  {selectedCycle?.rating != null ? selectedCycle.rating.toFixed(2) : "—"}
                </Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Cancellations</Text>
                <Text style={styles.breakdownValue}>
                  {selectedCycle?.cancellations != null ? selectedCycle.cancellations : "—"}
                </Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Peak unavailable hours</Text>
                <Text style={styles.breakdownValue}>
                  {selectedCycle?.peakUnavailableHours != null
                    ? `${formatHourNumber(selectedCycle.peakUnavailableHours)} hrs`
                    : "—"}
                </Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Weekend unavailable hours</Text>
                <Text style={styles.breakdownValue}>
                  {selectedCycle?.weekendUnavailableHours != null
                    ? `${formatHourNumber(selectedCycle.weekendUnavailableHours)} hrs`
                    : "—"}
                </Text>
              </View>
              <View style={[styles.breakdownRow, { borderBottomWidth: 0 }]}>
                <Text style={styles.breakdownLabel}>Revisit error %</Text>
                <Text style={styles.breakdownValue}>
                  {selectedCycle?.revisitErrorPct != null
                    ? `${selectedCycle.revisitErrorPct}%`
                    : "—"}
                </Text>
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  scrollContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xxxl,
  },
  mainHeading: {
    ...TYPOGRAPHY.h1,
    fontSize: 22,
    fontWeight: "800",
    color: "#0F172A",
    marginBottom: SPACING.lg,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingVertical: SPACING.sm,
  },
  summaryCol: {
    alignItems: "center",
    minWidth: 80,
  },
  badgeCircle: {
    alignItems: "center",
    justifyContent: "center",
  },
  summaryCount: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0F172A",
    marginTop: 10,
  },
  summaryLabel: {
    fontSize: 13,
    fontWeight: "500",
    color: "#64748B",
    marginTop: 2,
  },
  sectionDivider: {
    height: 8,
    backgroundColor: "#F1F5F9",
    marginHorizontal: -SPACING.md,
    marginVertical: SPACING.lg,
  },
  historyHeading: {
    ...TYPOGRAPHY.h2,
    fontSize: 20,
    fontWeight: "800",
    color: "#0F172A",
    marginBottom: SPACING.sm,
  },
  historyList: {
    backgroundColor: "#FFFFFF",
  },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 14,
  },
  historyRowBorder: {
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  historyRankTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0F172A",
  },
  historyPeriod: {
    fontSize: 13,
    color: "#64748B",
    marginTop: 2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.lg,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: SPACING.md,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#0F172A",
  },
  modalSub: {
    fontSize: 12.5,
    color: "#64748B",
    marginTop: 1,
  },
  breakdownList: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.md,
  },
  breakdownRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  breakdownLabel: {
    fontSize: 13.5,
    color: "#475569",
    fontWeight: "500",
  },
  breakdownValue: {
    fontSize: 14,
    color: "#0F172A",
    fontWeight: "700",
  },
});
