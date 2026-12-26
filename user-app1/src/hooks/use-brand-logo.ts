"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { getDb } from "@/lib/firebase/firestore";
import { getPublicCache, setPublicCache } from "@/lib/cache/offline-cache";
import {
  DEFAULT_BRAND_LOGO,
  getOptimizedLogoUrl,
  type BrandLogoVariant,
} from "@/lib/branding/logo";

type CachedBrandLogo = {
  url: string;
  updatedAt?: string | number | null;
};

const CACHE_KEY = "settings_brandLogo";

let memoryLogo: CachedBrandLogo | null = null;

export function useBrandLogo(variant: BrandLogoVariant = "header"): string {
  const [logo, setLogo] = useState<CachedBrandLogo>(() => memoryLogo || { url: "" });

  useEffect(() => {
    let cancelled = false;

    // 1. Hydrate immediately from IndexedDB cache to prevent flash/FOUT
    getPublicCache<CachedBrandLogo>(CACHE_KEY)
      .then((hit) => {
        if (!cancelled && hit?.data?.url) {
          memoryLogo = hit.data;
          setLogo(hit.data);
        }
      })
      .catch(() => {});

    // 2. Subscribe live to settings/app (fallback to settings/general)
    const db = getDb();
    if (!db) return () => { cancelled = true; };

    const unsubApp = onSnapshot(
      doc(db, "settings", "app"),
      (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          const url = String(data.brandLogoUrl || "").trim();
          const updatedAt =
            typeof data.brandLogoUpdatedAt === "string" || typeof data.brandLogoUpdatedAt === "number"
              ? data.brandLogoUpdatedAt
              : null;
          if (url) {
            const next = { url, updatedAt };
            memoryLogo = next;
            setLogo(next);
            void setPublicCache(CACHE_KEY, next);
          }
        }
      },
      () => {},
    );

    return () => {
      cancelled = true;
      unsubApp();
    };
  }, []);

  if (!logo.url) return DEFAULT_BRAND_LOGO;
  return getOptimizedLogoUrl(logo.url, variant, logo.updatedAt);
}
