import React from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "./src/context/AuthContext";
import { LanguageProvider } from "./src/context/LanguageContext";
import { BookingProvider } from "./src/context/BookingContext";
import { WalletProvider } from "./src/context/WalletContext";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { useLauncherIconSync } from "./src/hooks/useLauncherIconSync";

export default function App() {
  useLauncherIconSync();
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <LanguageProvider>
          <BookingProvider>
            <WalletProvider>
              <StatusBar style="dark" />
              <RootNavigator />
            </WalletProvider>
          </BookingProvider>
        </LanguageProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
