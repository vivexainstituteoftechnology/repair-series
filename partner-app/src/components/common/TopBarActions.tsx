import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { COLORS, RADIUS } from "../../config/theme";
import { useBookings } from "../../context/BookingContext";
import { useWallet } from "../../context/WalletContext";
import { navigateToRoute } from "../../navigation/navigationRef";
import { usePartnerNotifications } from "../../hooks/usePartnerNotifications";

interface TopBarActionsProps {
  showCalendar?: boolean;
  showAlerts?: boolean;
}

/**
 * Shared top status bar controls placed on top-level tabs and key screens:
 * Calendar shortcut and Alerts Bell with unread count.
 */
export const TopBarActions: React.FC<TopBarActionsProps> = ({
  showCalendar = true,
  showAlerts = true,
}) => {
  const navigation = useNavigation<any>();
  const { incomingRequests, pausedJobs } = useBookings();
  const { wallet } = useWallet();
  const { unreadCount: unreadInboxCount } = usePartnerNotifications();
  const pendingDues = wallet?.todayCashDueRupees || 0;
  const unreadAlertsCount =
    unreadInboxCount + incomingRequests.length + pausedJobs.length + (pendingDues > 0 ? 1 : 0);

  return (
    <View style={styles.row}>
      {showCalendar ? (
        <TouchableOpacity
          onPress={() => navigateToRoute("Calendar", undefined, navigation)}
          style={styles.iconBtn}
          accessibilityLabel="Open Calendar & Availability"
          activeOpacity={0.75}
        >
          <Ionicons name="calendar-outline" size={19} color={COLORS.text} />
        </TouchableOpacity>
      ) : null}

      {showAlerts ? (
        <TouchableOpacity
          onPress={() => navigateToRoute("Alerts", undefined, navigation)}
          style={styles.iconBtn}
          accessibilityLabel="Notifications & Alerts"
          activeOpacity={0.75}
        >
          <Ionicons name="notifications-outline" size={19} color={COLORS.text} />
          {unreadAlertsCount > 0 ? (
            <View style={styles.notifBadge}>
              <Text style={styles.notifBadgeText}>
                {unreadAlertsCount > 9 ? "9+" : unreadAlertsCount}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.backgroundSecondary,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  notifBadge: {
    position: "absolute",
    top: 2,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: COLORS.danger,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  notifBadgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "800",
  },
});
