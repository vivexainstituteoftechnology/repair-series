import { useEffect } from "react";
import { AppState, NativeModules, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../services/firebase";

const LAST_APPLIED_KEY = "rs_last_applied_launcher_icon";
const VALID_ICONS = new Set(["default", "dark", "festive", "minimal"]);

type LauncherIconNative = {
  getIcon?: () => Promise<string>;
  setIcon?: (name: string) => Promise<{ changed: boolean; name: string }>;
};

const nativeModule = NativeModules.LauncherIconModule as LauncherIconNative | undefined;

function normalizePreset(raw: unknown): string {
  const key = String(raw || "default").trim().toLowerCase();
  return VALID_ICONS.has(key) ? key : "default";
}

async function checkAndApplyPartnerLauncherIcon(): Promise<void> {
  if (Platform.OS !== "android" || !nativeModule?.setIcon) return;

  try {
    const snap = await getDoc(doc(db, "settings", "app"));
    if (!snap.exists()) return;
    const data = snap.data() as { launcherIcons?: { partner?: string } };
    const target = normalizePreset(data?.launcherIcons?.partner);

    const lastApplied = await AsyncStorage.getItem(LAST_APPLIED_KEY);
    if (lastApplied === target) return;

    const nativeCurrent = await nativeModule.getIcon?.().catch(() => null);
    if (nativeCurrent === target) {
      await AsyncStorage.setItem(LAST_APPLIED_KEY, target);
      return;
    }

    await nativeModule.setIcon(target);
    await AsyncStorage.setItem(LAST_APPLIED_KEY, target);
  } catch {
    // Non-fatal; retry on next launch/foreground
  }
}

/**
 * Syncs Partner App Android launcher icon from Firestore `settings/app.launcherIcons.partner`
 * on launch and whenever returning to foreground. Skips switching if unchanged.
 */
export function useLauncherIconSync(): void {
  useEffect(() => {
    void checkAndApplyPartnerLauncherIcon();

    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void checkAndApplyPartnerLauncherIcon();
      }
    });
    return () => {
      sub.remove();
    };
  }, []);
}
