import React from "react";
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { DayEarningsGroup, JobEarningEntry } from "../../types/wallet";

interface DayEarningsBottomSheetProps {
  visible: boolean;
  day: DayEarningsGroup | null;
  onClose: () => void;
  onPressBooking: (bookingId: string) => void;
}

function formatFullDate(dateKey: string): string {
  const parts = dateKey.split("-").map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return dateKey;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatCompletionTime(ms: number): string {
  if (!ms) return "";
  try {
    return new Date(ms).toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return "";
  }
}

function paymentBadgeProps(item: JobEarningEntry): {
  label: string;
  bg: string;
  text: string;
  border: string;
} {
  const mode = String(item.paymentMode || item.paymentMethod || "ONLINE").toUpperCase();
  if (mode === "VISIT_ONLY") {
    return {
      label: "Visit Only",
      bg: "#FEF3C7",
      text: "#92400E",
      border: "#FDE68A",
    };
  }
  if (mode.includes("CASH")) {
    return {
      label: "Cash",
      bg: "#F1F5F9",
      text: "#334155",
      border: "#CBD5E1",
    };
  }
  return {
    label: "Online",
    bg: "#ECFDF5",
    text: "#065F46",
    border: "#A7F3D0",
  };
}

export const DayEarningsBottomSheet: React.FC<DayEarningsBottomSheetProps> = ({
  visible,
  day,
  onClose,
  onPressBooking,
}) => {
  const insets = useSafeAreaInsets();
  if (!day) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableWithoutFeedback onPress={onClose}>
          <View style={styles.backdrop} />
        </TouchableWithoutFeedback>

        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(SPACING.lg, insets.bottom + SPACING.md) },
          ]}
        >
          {/* Grabber handle */}
          <View style={styles.handleWrap}>
            <View style={styles.handle} />
          </View>

          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1, paddingRight: SPACING.sm }}>
              <Text style={styles.dateTitle}>{formatFullDate(day.dateKey)}</Text>
              <Text style={styles.summaryMeta}>
                {day.jobsCount} Booking{day.jobsCount === 1 ? "" : "s"} · Total Earned{" "}
                <Text style={styles.summaryAmt}>
                  ₹{Math.round(day.totalEarningsRupees).toLocaleString("en-IN")}
                </Text>
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              activeOpacity={0.75}
              style={styles.closeBtn}
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={20} color={COLORS.text} />
            </TouchableOpacity>
          </View>

          {/* Bookings List */}
          <FlatList
            data={day.bookings}
            keyExtractor={(item) => item.bookingId}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            renderItem={({ item }) => {
              const badge = paymentBadgeProps(item);
              const title = item.variationName
                ? `${item.serviceName} — ${item.variationName}`
                : item.serviceName;
              const timeStr = formatCompletionTime(item.completedAtMs);

              return (
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => onPressBooking(item.bookingId)}
                  style={styles.bookingRow}
                >
                  <View style={{ flex: 1, paddingRight: SPACING.sm }}>
                    <Text style={styles.serviceTitle} numberOfLines={2}>
                      {title}
                    </Text>
                    <View style={styles.metaLine}>
                      <Text style={styles.metaText}>#{item.bookingCode}</Text>
                      {timeStr ? (
                        <Text style={styles.metaText}> · {timeStr}</Text>
                      ) : null}
                    </View>
                    <View style={styles.badgeRow}>
                      <View
                        style={[
                          styles.badge,
                          {
                            backgroundColor: badge.bg,
                            borderColor: badge.border,
                          },
                        ]}
                      >
                        <Text style={[styles.badgeText, { color: badge.text }]}>
                          {badge.label}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.amountCol}>
                    <Text style={styles.earningAmt}>
                      +₹{Math.round(item.partnerEarningRupees).toLocaleString("en-IN")}
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={15}
                      color={COLORS.textMuted}
                      style={{ marginTop: 4 }}
                    />
                  </View>
                </TouchableOpacity>
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <Text style={styles.emptyText}>No bookings recorded on this date.</Text>
              </View>
            }
          />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
  },
  sheet: {
    maxHeight: "78%",
    backgroundColor: COLORS.card,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  handleWrap: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 6,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  dateTitle: {
    ...TYPOGRAPHY.h2,
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.text,
  },
  summaryMeta: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  summaryAmt: {
    fontWeight: "800",
    color: COLORS.primary,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.backgroundSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  listContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.sm,
  },
  separator: {
    height: 1,
    backgroundColor: COLORS.borderLight,
  },
  bookingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: SPACING.md,
  },
  serviceTitle: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 14,
    color: COLORS.text,
    lineHeight: 19,
  },
  metaLine: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 3,
  },
  metaText: {
    ...TYPOGRAPHY.small,
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: "500",
  },
  badgeRow: {
    flexDirection: "row",
    marginTop: 6,
  },
  badge: {
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  amountCol: {
    alignItems: "flex-end",
  },
  earningAmt: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.successDark,
  },
  emptyWrap: {
    paddingVertical: SPACING.xl,
    alignItems: "center",
  },
  emptyText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
});
