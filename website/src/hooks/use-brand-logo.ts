"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { getDb } from "@/lib/firebase/firestore";
import { getPublicCache, setPublicCache } from "@/lib/cache/offline-cache";
import { getOptimizedLogoUrl, type BrandLogoVariant } from "@/lib/branding/logo";

type CachedBrandLogo = {
  url: string;
  updatedAt?: string | number | null;
};

const CACHE_KEY = "settings_customerLogo_v2";
let memoryLogo: CachedBrandLogo | null = null;

export function useBrandLogo(variant: BrandLogoVariant = "header"): string {
  const [logo, setLogo] = useState<CachedBrandLogo>(() => memoryLogo || { url: "" });

  useEffect(() => {
    let cancelled = false;

    getPublicCache<CachedBrandLogo>(CACHE_KEY)
      .then((hit) => {
        if (!cancelled && hit?.data?.url) {
          memoryLogo = hit.data;
          setLogo(hit.data);
        }
      })
      .catch(() => {});

    const db = getDb();
    if (!db) return () => { cancelled = true; };

    const unsubApp = onSnapshot(
      doc(db, "settings", "app"),
      (snap) => {
        if (cancelled || !snap.exists()) return;
        const data = snap.data() as {
          logos?: { customer?: { url?: string; updatedAt?: string | number | null } };
          customerLogoUrl?: string;
          brandLogoUrl?: string;
          brandLogoUpdatedAt?: string | number | null;
        };
        const customerEntry = data.logos?.customer;
        const url = String(
          customerEntry?.url || data.customerLogoUrl || data.brandLogoUrl || "",
        ).trim();
        const updatedAt =
          customerEntry?.updatedAt ?? data.brandLogoUpdatedAt ?? null;
        if (url) {
          const next = { url, updatedAt };
          memoryLogo = next;
          setLogo(next);
          void setPublicCache(CACHE_KEY, next);
        } else {
          memoryLogo = { url: "" };
          setLogo({ url: "" });
        }
      },
      () => {},
    );

    return () => {
      cancelled = true;
      unsubApp();
    };
  }, []);

  if (!logo.url) return "";
  return getOptimizedLogoUrl(logo.url, variant, logo.updatedAt);
}
