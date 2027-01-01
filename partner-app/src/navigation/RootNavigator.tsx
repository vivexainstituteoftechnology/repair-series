import React, { useState } from "react";
import { View } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { navigationRef } from "./navigationRef";
import { useAuth } from "../context/AuthContext";
import {
  PartnerBootSkeleton,
  PartnerSplashScreen,
} from "../components/common/PartnerSplashScreen";
import { LoginScreen } from "../screens/auth/LoginScreen";
import { PartnerRegisterScreen } from "../screens/auth/PartnerRegisterScreen";
import { PendingApprovalScreen } from "../screens/auth/PendingApprovalScreen";
import { MainTabNavigator } from "./MainTabNavigator";
import { JobDetailScreen } from "../screens/jobs/JobDetailScreen";
import { RequestPayoutScreen } from "../screens/earnings/RequestPayoutScreen";
import { CashSettlementScreen } from "../screens/earnings/CashSettlementScreen";
import { BankTransfersScreen } from "../screens/earnings/BankTransfersScreen";
import { BankTransferDetailScreen } from "../screens/earnings/BankTransferDetailScreen";
import { MonthlyEarningsDetailScreen } from "../screens/earnings/MonthlyEarningsDetailScreen";
import { AlertsScreen } from "../screens/alerts/AlertsScreen";
import { CalendarScreen } from "../screens/calendar/CalendarScreen";
import { TargetMetricDetailScreen } from "../screens/target/TargetMetricDetailScreen";
import { PastRanksScreen } from "../screens/target/PastRanksScreen";
import { PartnerSupportScreen } from "../screens/profile/PartnerSupportScreen";
import { LegalScreen } from "../screens/profile/LegalScreen";
import { AppSettingsScreen } from "../screens/profile/AppSettingsScreen";
import { MyHubScreen } from "../screens/profile/MyHubScreen";
import { PartnerChatScreen } from "../screens/chat/PartnerChatScreen";
import { GlobalFloatingHelpButton } from "../components/common/GlobalFloatingHelpButton";

const Stack = createNativeStackNavigator();

export const RootNavigator = () => {
  const { user, partnerDoc, isLoading, isOperational } = useAuth();
  const [splashDone, setSplashDone] = useState(false);
  const [currentRouteName, setCurrentRouteName] = useState("Dashboard");

  const syncRouteName = () => {
    try {
      const route = navigationRef.getCurrentRoute();
      if (route?.name) {
        setCurrentRouteName(route.name);
      }
    } catch {
      /* ignore before mount */
    }
  };

  if (!splashDone) {
    return <PartnerSplashScreen onFinish={() => setSplashDone(true)} />;
  }

  if (isLoading) {
    return <PartnerBootSkeleton />;
  }

  return (
    <View style={{ flex: 1 }}>
    <NavigationContainer
      ref={navigationRef}
      onReady={syncRouteName}
      onStateChange={syncRouteName}
    >
      <Stack.Navigator key="partner-root-stack-v3" screenOptions={{ headerShown: false }}>
        {!user || !partnerDoc ? (
          <>
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen name="Register" component={PartnerRegisterScreen} />
          </>
        ) : !isOperational ? (
          <>
            <Stack.Screen
              name="PendingApproval"
              component={PendingApprovalScreen}
            />
            <Stack.Screen
              name="Register"
              component={PartnerRegisterScreen}
              options={{ animation: "slide_from_right" }}
            />
          </>
        ) : (
          <>
            <Stack.Screen name="MainTabs" component={MainTabNavigator} />
            <Stack.Screen
              name="JobDetail"
              component={JobDetailScreen}
              options={{ animation: "slide_from_right" }}
            />
            <Stack.Screen
              name="RequestPayout"
              component={RequestPayoutScreen}
              options={{ animation: "slide_from_bottom" }}
            />
            <Stack.Screen
              name="CashSettlement"
              component={CashSettlementScreen}
              options={{ animation: "slide_from_bottom" }}
            />
            <Stack.Screen
              name="BankTransfers"
              component={BankTransfersScreen}
              options={{ animation: "slide_from_right" }}
            />
            <Stack.Screen
              name="BankTransferDetail"
              component={BankTransferDetailScreen}
              options={{ animation: "slide_from_right" }}
            />
            <Stack.Screen
              name="MonthlyEarningsDetail"
              component={MonthlyEarningsDetailScreen}
              options={{ animation: "slide_from_right" }}
            />
            <Stack.Screen
              name="Alerts"
              component={AlertsScreen}
              options={{ animation: "slide_from_right" }}
            />
            <Stack.Screen
              name="Calendar"
              component={CalendarScreen}
              options={{ animation: "slide_from_right" }}
            />
            <Stack.Screen
              name="TargetMetricDetail"
              component={TargetMetricDetailScreen}
              options={{ animation: "slide_from_right" }}
            />
            <Stack.Screen
              name="PastRanks"
              component={PastRanksScreen}
              options={{ animation: "slide_from_right" }}
            />
            <Stack.Screen
              name="MyHub"
              component={MyHubScreen}
              options={{ animation: "slide_from_right" }}
            />
            <Stack.Screen
              name="AppSettings"
              component={AppSettingsScreen}
              options={{ animation: "slide_from_right" }}
            />
            <Stack.Screen
              name="PartnerSupport"
              component={PartnerSupportScreen}
              options={{ animation: "slide_from_right" }}
            />
            <Stack.Screen
              name="Legal"
              component={LegalScreen}
              options={{ animation: "slide_from_right" }}
            />
            <Stack.Screen
              name="PartnerChat"
              component={PartnerChatScreen}
              options={{ animation: "slide_from_right" }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
    <GlobalFloatingHelpButton
      currentRouteName={currentRouteName}
      visible={Boolean(user && partnerDoc && isOperational)}
    />
    </View>
  );
};
