import React, { useEffect } from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { DashboardScreen } from "../screens/dashboard/DashboardScreen";
import { JobsScreen } from "../screens/jobs/JobsScreen";
import { EarningsScreen } from "../screens/earnings/EarningsScreen";
import { TargetScreen } from "../screens/target/TargetScreen";
import { ProfileScreen } from "../screens/profile/ProfileScreen";
import { COLORS } from "../config/theme";
import { useBookings } from "../context/BookingContext";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { IncomingJobAlertModal } from "../components/dashboard/IncomingJobAlertModal";
import {
  registerForPushNotificationsAsync,
  setupNotificationListeners,
} from "../services/notificationService";
import { navigateFromNotification } from "./navigationRef";

const Tab = createBottomTabNavigator();

import { View } from "react-native";
export const MainTabNavigator = () => {
  const insets = useSafeAreaInsets();
  const { partnerDoc } = useAuth();
  const { t } = useLanguage();
  const {
    incomingRequests,
    incomingAlertBooking,
    dismissIncomingAlert,
    triggerIncomingAlertForBooking,
    acceptBooking,
    declineBooking,
  } = useBookings();

  useEffect(() => {
    if (!partnerDoc?.id) return;
    void registerForPushNotificationsAsync(partnerDoc.id);

    const cleanup = setupNotificationListeners({
      onIncomingBooking: (bookingId) => {
        triggerIncomingAlertForBooking(bookingId);
      },
      onNavigateToBooking: (bookingId) => {
        dismissIncomingAlert();
        navigateFromNotification("JobDetail", { bookingId });
      },
    });

    return cleanup;
  }, [partnerDoc?.id, triggerIncomingAlertForBooking, dismissIncomingAlert]);

  const urgentCount = incomingRequests.length;

  return (
    <View style={{ flex: 1 }}>
      <Tab.Navigator
        key="partner-main-tabs-v3"
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: COLORS.primary,
          tabBarInactiveTintColor: COLORS.textTertiary,
          tabBarStyle: {
            backgroundColor: COLORS.card,
            borderTopColor: COLORS.border,
            borderTopWidth: 1,
            height: 58 + Math.max(8, insets.bottom),
            paddingBottom: Math.max(8, insets.bottom),
            paddingTop: 6,
            paddingHorizontal: 4,
            elevation: 8,
            width: "100%",
          },
          tabBarItemStyle: {
            flex: 1,
            minWidth: 0,
            paddingHorizontal: 2,
          },
          tabBarLabelStyle: {
            fontSize: 10.5,
            fontWeight: "600",
          },
          tabBarIcon: ({ focused, color, size }) => {
            if (route.name === "Target") {
              return (
                <MaterialCommunityIcons
                  name={focused ? "target" : "bullseye"}
                  size={size}
                  color={color}
                />
              );
            }
            let iconName: keyof typeof Ionicons.glyphMap = "home";
            if (route.name === "Dashboard") {
              iconName = focused ? "home" : "home-outline";
            } else if (route.name === "Jobs") {
              iconName = focused ? "briefcase" : "briefcase-outline";
            } else if (route.name === "Earnings") {
              iconName = focused ? "wallet" : "wallet-outline";
            } else if (route.name === "Profile") {
              iconName = focused ? "person" : "person-outline";
            }
            return <Ionicons name={iconName} size={size} color={color} />;
          },
        })}
      >
        <Tab.Screen
          name="Dashboard"
          component={DashboardScreen}
          options={{ tabBarLabel: t("tabs.home") }}
        />
        <Tab.Screen
          name="Jobs"
          component={JobsScreen}
          options={{
            tabBarLabel: t("tabs.jobs"),
            tabBarBadge: urgentCount > 0 ? urgentCount : undefined,
            tabBarBadgeStyle: { backgroundColor: COLORS.danger, fontSize: 10 },
          }}
        />
        <Tab.Screen
          name="Earnings"
          component={EarningsScreen}
          options={{ tabBarLabel: t("tabs.earnings") }}
        />
        <Tab.Screen
          name="Target"
          component={TargetScreen}
          options={{ tabBarLabel: t("tabs.target") }}
        />
        <Tab.Screen
          name="Profile"
          component={ProfileScreen}
          options={{ tabBarLabel: t("tabs.profile") }}
        />
      </Tab.Navigator>

      <IncomingJobAlertModal
        visible={Boolean(incomingAlertBooking)}
        booking={incomingAlertBooking}
        onAccept={acceptBooking}
        onDecline={declineBooking}
        onViewDetails={(bookingId) => {
          dismissIncomingAlert();
          navigateFromNotification("JobDetail", { bookingId });
        }}
        onDismiss={dismissIncomingAlert}
      />
    </View>
  );
};
