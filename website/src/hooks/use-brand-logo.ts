"use client";

import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { getDb } from "@/lib/firebase/firestore";
import { getPublicCache, setPublicCache } from "@/lib/cache/offline-cache";
import { getOptimizedLogoUrl, type BrandLogoVariant } from "@/lib/branding/logo";

export type CachedBrandLogo = {
  url: string;
  updatedAt?: string | number | null;
};

const CACHE_KEY = "settings_customerLogo_v2";
const LS_KEY = "rs_brand_logo_v2";
let memoryLogo: CachedBrandLogo | null = null;

function readLocalStorageLogo(): CachedBrandLogo | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedBrandLogo;
    if (parsed && typeof parsed.url === "string" && parsed.url.trim()) {
      return { url: parsed.url.trim(), updatedAt: parsed.updatedAt ?? null };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function writeLocalStorageLogo(logo: CachedBrandLogo) {
  if (typeof window === "undefined") return;
  try {
    if (logo.url) {
      window.localStorage.setItem(LS_KEY, JSON.stringify(logo));
    } else {
      window.localStorage.removeItem(LS_KEY);
    }
  } catch {
    /* ignore */
  }
}

const BrandLogoContext = createContext<CachedBrandLogo>({ url: "", updatedAt: null });

export function BrandLogoProvider({
  initialLogo,
  children,
}: {
  initialLogo?: CachedBrandLogo | null;
  children: ReactNode;
}) {
  const [logo, setLogo] = useState<CachedBrandLogo>(() => {
    if (initialLogo?.url) {
      memoryLogo = { url: initialLogo.url.trim(), updatedAt: initialLogo.updatedAt ?? null };
      return memoryLogo;
    }
    return memoryLogo || { url: "", updatedAt: null };
  });

  useEffect(() => {
    let cancelled = false;

    const persistLogo = (next: CachedBrandLogo) => {
      memoryLogo = next;
      setLogo(next);
      writeLocalStorageLogo(next);
      if (next.url) {
        void setPublicCache(CACHE_KEY, next);
      }
    };

    if (initialLogo?.url) {
      const normalized = {
        url: initialLogo.url.trim(),
        updatedAt: initialLogo.updatedAt ?? null,
      };
      memoryLogo = normalized;
      writeLocalStorageLogo(normalized);
      void setPublicCache(CACHE_KEY, normalized);
    } else {
      const lsHit = readLocalStorageLogo();
      if (lsHit) {
        memoryLogo = lsHit;
        setLogo(lsHit);
      } else {
        getPublicCache<CachedBrandLogo>(CACHE_KEY)
          .then((hit) => {
            if (!cancelled && hit?.data?.url) {
              const next = { url: hit.data.url.trim(), updatedAt: hit.data.updatedAt ?? null };
              memoryLogo = next;
              setLogo(next);
              writeLocalStorageLogo(next);
            }
          })
          .catch(() => {});
      }
    }

    const db = getDb();
    if (!db) {
      return () => {
        cancelled = true;
      };
    }

    const applyLogo = (urlRaw: unknown, updatedAtRaw: unknown) => {
      const url = String(urlRaw || "").trim();
      const updatedAt = (updatedAtRaw as string | number | null | undefined) ?? null;
      if (url) {
        persistLogo({ url, updatedAt });
      }
    };

    const fetchPublicFallback = () => {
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
    };

    const unsubApp = onSnapshot(
      doc(db, "settings", "app"),
      (snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          fetchPublicFallback();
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
        const updatedAt = customerEntry?.updatedAt ?? data.brandLogoUpdatedAt ?? null;
        if (url) {
          applyLogo(url, updatedAt);
        } else {
          persistLogo({ url: "", updatedAt: null });
        }
      },
      () => {
        if (cancelled) return;
        fetchPublicFallback();
      },
    );

    return () => {
      cancelled = true;
      unsubApp();
    };
  }, [initialLogo?.url, initialLogo?.updatedAt]);

  return createElement(BrandLogoContext.Provider, { value: logo }, children);
}

export function useBrandLogo(variant: BrandLogoVariant = "header"): string {
  const logo = useContext(BrandLogoContext);
  if (!logo.url) return "";
  return getOptimizedLogoUrl(logo.url, variant, logo.updatedAt);
}
