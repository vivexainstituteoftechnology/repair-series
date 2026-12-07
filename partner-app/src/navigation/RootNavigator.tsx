import React, { useState } from "react";
import {
  NavigationContainer,
  createNavigationContainerRef,
} from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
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
import { PartnerSupportScreen } from "../screens/profile/PartnerSupportScreen";
import { PartnerChatScreen } from "../screens/chat/PartnerChatScreen";

const Stack = createNativeStackNavigator();
export const navigationRef = createNavigationContainerRef<any>();

export function navigateFromNotification(screen: string, params?: Record<string, any>) {
  if (navigationRef.isReady()) {
    navigationRef.navigate(screen, params);
  }
}

export const RootNavigator = () => {
  const { user, partnerDoc, isLoading, isOperational } = useAuth();
  const [splashDone, setSplashDone] = useState(false);

  if (!splashDone) {
    return <PartnerSplashScreen onFinish={() => setSplashDone(true)} />;
  }

  if (isLoading) {
    return <PartnerBootSkeleton />;
  }

  return (
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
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
              name="PartnerSupport"
              component={PartnerSupportScreen}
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
  );
};
