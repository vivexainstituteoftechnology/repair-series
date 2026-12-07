import React, { useEffect } from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { DashboardScreen } from "../screens/dashboard/DashboardScreen";
import { JobsScreen } from "../screens/jobs/JobsScreen";
import { EarningsScreen } from "../screens/earnings/EarningsScreen";
import { AlertsScreen } from "../screens/alerts/AlertsScreen";
import { ProfileScreen } from "../screens/profile/ProfileScreen";
import { COLORS } from "../config/theme";
import { useBookings } from "../context/BookingContext";
import { useAuth } from "../context/AuthContext";
import { IncomingJobAlertModal } from "../components/dashboard/IncomingJobAlertModal";
import {
  registerForPushNotificationsAsync,
  setupNotificationListeners,
} from "../services/notificationService";
import { navigateFromNotification } from "./RootNavigator";

const Tab = createBottomTabNavigator();

export const MainTabNavigator = () => {
  const { partnerDoc } = useAuth();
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
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: COLORS.primary,
          tabBarInactiveTintColor: COLORS.textTertiary,
          tabBarStyle: {
            backgroundColor: COLORS.card,
            borderTopColor: COLORS.border,
            borderTopWidth: 1,
            height: 62,
            paddingBottom: 8,
            paddingTop: 6,
            elevation: 8,
          },
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: "600",
          },
          tabBarIcon: ({ focused, color, size }) => {
            let iconName: keyof typeof Ionicons.glyphMap = "home";
            if (route.name === "Dashboard") {
              iconName = focused ? "home" : "home-outline";
            } else if (route.name === "Jobs") {
              iconName = focused ? "briefcase" : "briefcase-outline";
            } else if (route.name === "Earnings") {
              iconName = focused ? "wallet" : "wallet-outline";
            } else if (route.name === "Alerts") {
              iconName = focused ? "notifications" : "notifications-outline";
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
          options={{ tabBarLabel: "Home" }}
        />
        <Tab.Screen
          name="Jobs"
          component={JobsScreen}
          options={{
            tabBarLabel: "Jobs",
            tabBarBadge: urgentCount > 0 ? urgentCount : undefined,
            tabBarBadgeStyle: { backgroundColor: COLORS.danger, fontSize: 10 },
          }}
        />
        <Tab.Screen
          name="Earnings"
          component={EarningsScreen}
          options={{ tabBarLabel: "Earnings" }}
        />
        <Tab.Screen
          name="Alerts"
          component={AlertsScreen}
          options={{
            tabBarLabel: "Alerts",
            tabBarBadge: urgentCount > 0 ? urgentCount : undefined,
            tabBarBadgeStyle: { backgroundColor: COLORS.warning, fontSize: 10 },
          }}
        />
        <Tab.Screen
          name="Profile"
          component={ProfileScreen}
          options={{ tabBarLabel: "Profile" }}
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
