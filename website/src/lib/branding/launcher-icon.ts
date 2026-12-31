"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";

export type LauncherIconPreset = "default" | "diwali" | "xmas" | "republic_day";

export const VALID_LAUNCHER_ICONS: ReadonlySet<LauncherIconPreset> = new Set([
  "default",
  "diwali",
  "xmas",
  "republic_day",
]);

export function normalizeLauncherIcon(raw: unknown): LauncherIconPreset {
  const key = String(raw || "default").trim().toLowerCase() as LauncherIconPreset;
  return VALID_LAUNCHER_ICONS.has(key) ? key : "default";
}

interface LauncherIconNativePlugin {
  getIcon(): Promise<{ name: string }>;
  setIcon(options: { name: LauncherIconPreset }): Promise<{ changed: boolean; name: string }>;
}

const LauncherIcon = registerPlugin<LauncherIconNativePlugin>("LauncherIcon");
const LAST_APPLIED_KEY = "rs_last_applied_launcher_icon";

/**
 * Applies the selected launcher icon alias on native Android via LauncherIconPlugin.
 * Skips calling native PackageManager when the icon already matches the last applied value.
 */
export async function syncCustomerLauncherIcon(rawPreset: unknown): Promise<void> {
  if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return;
  if (Capacitor.getPlatform() !== "android") return;

  const target = normalizeLauncherIcon(rawPreset);
  try {
    const cached = window.localStorage.getItem(LAST_APPLIED_KEY);
    if (cached === target) return;

    const current = await LauncherIcon.getIcon().catch(() => null);
    if (current?.name === target) {
      window.localStorage.setItem(LAST_APPLIED_KEY, target);
      return;
    }

    await LauncherIcon.setIcon({ name: target });
    window.localStorage.setItem(LAST_APPLIED_KEY, target);
  } catch (err) {
    console.warn("[launcher-icon] Could not switch icon:", err);
  }
}
