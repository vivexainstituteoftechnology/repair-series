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

    const applyLogo = (urlRaw: unknown, updatedAtRaw: unknown) => {
      const url = String(urlRaw || "").trim();
      const updatedAt = (updatedAtRaw as string | number | null | undefined) ?? null;
      if (url) {
        const next = { url, updatedAt };
        memoryLogo = next;
        setLogo(next);
        void setPublicCache(CACHE_KEY, next);
      }
    };

    const unsubApp = onSnapshot(
      doc(db, "settings", "app"),
      (snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          void fetch("/api/settings/public")
            .then((r) => (r.ok ? r.json() : null))
            .then((json) => {
              if (cancelled || !json) return;
              applyLogo(
                json.logos?.customer?.url || json.brandLogoUrl,
                json.logos?.customer?.updatedAt ?? json.brandLogoUpdatedAt,
              );
            })
            .catch(() => {});
          return;
        }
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
          applyLogo(url, updatedAt);
        } else {
          memoryLogo = { url: "" };
          setLogo({ url: "" });
        }
      },
      () => {
        if (cancelled) return;
        void fetch("/api/settings/public")
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => {
            if (cancelled || !json) return;
            applyLogo(
              json.logos?.customer?.url || json.brandLogoUrl,
              json.logos?.customer?.updatedAt ?? json.brandLogoUpdatedAt,
            );
          })
          .catch(() => {});
      },
    );

    return () => {
      cancelled = true;
      unsubApp();
    };
  }, []);

  if (!logo.url) return "";
  return getOptimizedLogoUrl(logo.url, variant, logo.updatedAt);
}
