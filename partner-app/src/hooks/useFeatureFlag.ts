import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { db } from "../services/firebase";

const FLAGS_CACHE_KEY = "rs_partner_feature_flags_v1";

const DEFAULT_FLAGS: Record<string, boolean> = {
  wallPanel: true,
  chat: true,
  onlineVisitOnly: true,
  promoBanners: true,
  partnerOtpFallback: true,
  dynamicLogo: true,
};

let memoryFlags: Record<string, boolean> = { ...DEFAULT_FLAGS };

export function usePartnerFeatureFlag(key: string, defaultValue = true): boolean {
  const [flags, setFlags] = useState<Record<string, boolean>>(memoryFlags);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(FLAGS_CACHE_KEY)
      .then((raw) => {
        if (!raw || cancelled) return;
        const parsed = JSON.parse(raw) as Record<string, boolean>;
        if (parsed && typeof parsed === "object") {
          memoryFlags = { ...DEFAULT_FLAGS, ...parsed };
          setFlags(memoryFlags);
        }
      })
      .catch(() => {});

    const unsub = onSnapshot(
      doc(db, "settings", "featureFlags"),
      (snap) => {
        if (cancelled || !snap.exists()) return;
        const next: Record<string, boolean> = { ...DEFAULT_FLAGS };
        for (const [k, v] of Object.entries(snap.data() || {})) {
          if (typeof v === "boolean") next[k] = v;
        }
        memoryFlags = next;
        setFlags(next);
        AsyncStorage.setItem(FLAGS_CACHE_KEY, JSON.stringify(next)).catch(() => {});
      },
      () => {},
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  return typeof flags[key] === "boolean" ? flags[key] : defaultValue;
}
