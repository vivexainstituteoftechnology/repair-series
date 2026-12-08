import Constants from "expo-constants";
import { Platform } from "react-native";

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBiSu-xHo8EcAFHE_Y321AbpRz08-5wyzQ",
  authDomain: "repair-series.firebaseapp.com",
  projectId: "repair-series",
  storageBucket: "repair-series.firebasestorage.app",
  messagingSenderId: "180059659434",
  appId: "1:180059659434:web:a03f46d8ce9ad56dc404d3",
  measurementId: "G-49R5V1V8X5",
};

/**
 * Resolves the backend Next.js API URL based on platform.
 * - Production builds use PRODUCTION_API_BASE_URL unless EXPO_PUBLIC_API_URL is set
 * - Expo Go / Dev Client on physical LAN resolves Metro's LAN IP automatically on port 3000
 * - Android Emulator falls back to 10.0.2.2:3000; iOS Simulator / Web uses localhost:3000
 */
export const PRODUCTION_API_BASE_URL = "https://www.repairseries.in";

function detectExpoLanHost(): string | null {
  try {
    const manifest2Host = (Constants as unknown as {
      manifest2?: { extra?: { expoGo?: { debuggerHost?: string }; expoClient?: { hostUri?: string } } };
    }).manifest2;
    const rawUri =
      Constants.expoConfig?.hostUri ||
      manifest2Host?.extra?.expoGo?.debuggerHost ||
      manifest2Host?.extra?.expoClient?.hostUri ||
      "";
    const host = String(rawUri).split(":")[0]?.trim();
    if (!host) return null;
    if (host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "10.0.2.2") {
      return null;
    }
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      return host;
    }
    return null;
  } catch {
    return null;
  }
}

export const DEFAULT_API_BASE_URL = (() => {
  const configured =
    typeof process !== "undefined" ? process.env?.EXPO_PUBLIC_API_URL : undefined;
  if (configured && configured.trim()) {
    return configured.trim().replace(/\/+$/, "");
  }
  if (typeof __DEV__ !== "undefined" && !__DEV__) {
    return PRODUCTION_API_BASE_URL;
  }
  if (Platform.OS === "web" && typeof window !== "undefined" && window.location?.hostname) {
    const proto = window.location.protocol === "https:" ? "https:" : "http:";
    return `${proto}//${window.location.hostname}:3000`;
  }
  const lanHost = detectExpoLanHost();
  if (lanHost) {
    return `http://${lanHost}:3000`;
  }
  if (Platform.OS === "android") {
    return "http://10.0.2.2:3000";
  }
  return "http://localhost:3000";
})();

export const NETWORK_LAN_API_URL = "http://192.168.1.40:3000";

const envPhone =
  (typeof process !== "undefined" ? process.env?.EXPO_PUBLIC_SUPPORT_PHONE : undefined)?.trim() ||
  "+91 93117 88877";
const envWhatsApp =
  (typeof process !== "undefined" ? process.env?.EXPO_PUBLIC_SUPPORT_WHATSAPP : undefined)
    ?.replace(/\D/g, "") ||
  envPhone.replace(/\D/g, "") ||
  "919311788877";
const envEmail =
  (typeof process !== "undefined" ? process.env?.EXPO_PUBLIC_SUPPORT_EMAIL : undefined)?.trim() ||
  "support@repairseries.com";

export const APP_INFO = {
  name: "Repair Series Partner",
  version: "1.0.0",
  supportPhone: envPhone,
  supportWhatsApp: envWhatsApp,
  supportEmail: envEmail,
  operatingCities: ["Gurugram", "Hyderabad", "Aligarh"],
};
