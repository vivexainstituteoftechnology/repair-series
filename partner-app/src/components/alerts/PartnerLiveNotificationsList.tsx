import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { usePartnerNotifications, type PartnerInboxItem } from "../../hooks/usePartnerNotifications";
import { navigateToRoute } from "../../navigation/navigationRef";

export const PartnerLiveNotificationsList: React.FC = () => {
  const { notifications, loading, markRead, markAllRead } = usePartnerNotifications();

  // In-app inbox displays ONLY announcements/broadcasts sent from the Admin Panel.
  // Routine booking/payment/system alerts continue delivering as device push notifications.
  const adminNotifications = React.useMemo(
    () =>
      notifications.filter(
        (n) =>
          n.source === "broadcast" ||
          n.source === "admin" ||
          n.type === "broadcast" ||
          String(n.eventType || "").toLowerCase() === "broadcast",
      ),
    [notifications],
  );
  const unreadCount = React.useMemo(
    () => adminNotifications.filter((n) => !n.read).length,
    [adminNotifications],
  );

  const handlePress = async (item: PartnerInboxItem) => {
    await markRead(item);
    if (item.bookingId) {
      navigateToRoute("BookingDetail", { bookingId: item.bookingId });
    } else if (item.link === "/earnings") {
      navigateToRoute("Earnings");
    }
  };

  if (loading && !adminNotifications.length) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptySubtitle}>Loading announcements...</Text>
      </View>
    );
  }

  if (!adminNotifications.length) {
    return (
      <View style={styles.emptyBox}>
        <Ionicons name="megaphone-outline" size={32} color={COLORS.textMuted} />
        <Text style={styles.emptyTitle}>No Admin Announcements</Text>
        <Text style={styles.emptySubtitle}>
          Important announcements and updates sent by the Repair Series Admin team will appear here.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.wrapper}>
      <View style={styles.headerRow}>
        <Text style={styles.sectionTitle}>
          Admin Announcements {unreadCount > 0 ? `(${unreadCount} unread)` : ""}
        </Text>
        {unreadCount > 0 ? (
          <TouchableOpacity onPress={() => void markAllRead()} activeOpacity={0.75}>
            <Text style={styles.markAllText}>Mark all read</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {adminNotifications.map((item) => {
        return (
          <TouchableOpacity
            key={item.id}
            activeOpacity={0.85}
            onPress={() => void handlePress(item)}
            style={[styles.card, !item.read && styles.unreadCard]}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: "#FFF3EB" },
              ]}
            >
              <Ionicons
                name="megaphone"
                size={20}
                color={COLORS.primary}
              />
            </View>
            <View style={styles.content}>
              <View style={styles.topRow}>
                <Text style={styles.title} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.time}>{item.timestamp}</Text>
              </View>
              {item.message ? <Text style={styles.message}>{item.message}</Text> : null}
            </View>
            {!item.read ? <View style={styles.unreadDot} /> : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: SPACING.md,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: SPACING.sm,
  },
  sectionTitle: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  markAllText: {
    ...TYPOGRAPHY.small,
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.primary,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.sm,
  },
  unreadCard: {
    borderColor: COLORS.primary,
    backgroundColor: "#FFFDFB",
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    alignItems: "center",
    justifyContent: "center",
    marginRight: SPACING.md,
  },
  content: {
    flex: 1,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 2,
  },
  title: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 13,
    color: COLORS.text,
    flex: 1,
  },
  time: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    color: COLORS.textMuted,
    marginLeft: 6,
  },
  message: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
    marginLeft: SPACING.xs,
  },
  emptyBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: SPACING.xl,
    paddingHorizontal: SPACING.lg,
  },
  emptyTitle: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 15,
    color: COLORS.text,
    marginTop: SPACING.sm,
  },
  emptySubtitle: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    textAlign: "center",
    marginTop: 4,
  },
});
