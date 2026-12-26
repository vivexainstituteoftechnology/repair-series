"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { getDb } from "@/lib/firebase/firestore";
import { getPublicCache, setPublicCache } from "@/lib/cache/offline-cache";

export type FeatureFlagKey =
  | "wallPanel"
  | "chat"
  | "onlineVisitOnly"
  | "promoBanners"
  | "partnerOtpFallback"
  | "dynamicLogo"
  | string;

const CACHE_KEY = "settings_featureFlags";

const DEFAULT_FLAGS: Record<string, boolean> = {
  wallPanel: true,
  chat: true,
  onlineVisitOnly: true,
  promoBanners: true,
  partnerOtpFallback: true,
  dynamicLogo: true,
};

let memoryFlags: Record<string, boolean> = { ...DEFAULT_FLAGS };
const listeners = new Set<(flags: Record<string, boolean>) => void>();
let firestoreUnsub: (() => void) | null = null;
let subscriberCount = 0;

function notify() {
  for (const fn of listeners) fn(memoryFlags);
}

function ensureSubscription() {
  subscriberCount += 1;
  if (firestoreUnsub) return;

  getPublicCache<Record<string, boolean>>(CACHE_KEY)
    .then((hit) => {
      if (hit?.data && typeof hit.data === "object") {
        memoryFlags = { ...DEFAULT_FLAGS, ...hit.data };
        notify();
      }
    })
    .catch(() => {});

  const db = getDb();
  if (!db) return;

  firestoreUnsub = onSnapshot(
    doc(db, "settings", "featureFlags"),
    (snap) => {
      if (snap.exists()) {
        const next: Record<string, boolean> = { ...DEFAULT_FLAGS };
        for (const [k, v] of Object.entries(snap.data() || {})) {
          if (typeof v === "boolean") next[k] = v;
        }
        memoryFlags = next;
        void setPublicCache(CACHE_KEY, next);
        notify();
      }
    },
    () => {},
  );
}

function releaseSubscription() {
  subscriberCount = Math.max(0, subscriberCount - 1);
  if (subscriberCount === 0 && firestoreUnsub) {
    firestoreUnsub();
    firestoreUnsub = null;
  }
}

export function useFeatureFlags(): Record<string, boolean> {
  const [flags, setFlags] = useState<Record<string, boolean>>(memoryFlags);

  useEffect(() => {
    listeners.add(setFlags);
    ensureSubscription();
    setFlags(memoryFlags);
    return () => {
      listeners.delete(setFlags);
      releaseSubscription();
    };
  }, []);

  return flags;
}

export function useFeatureFlag(key: FeatureFlagKey, defaultValue = true): boolean {
  const flags = useFeatureFlags();
  return typeof flags[key] === "boolean" ? flags[key] : defaultValue;
}
