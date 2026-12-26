import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { db } from "../services/firebase";

const LOGO_CACHE_KEY = "rs_partner_brand_logo_v1";

type CachedLogo = {
  url: string;
  updatedAt?: string | number | null;
};

let memoryLogo: CachedLogo | null = null;

function optimizeCloudinaryLogo(rawUrl: string, size = 256, version?: string | number | null): string {
  const base = String(rawUrl || "").trim();
  if (!base) return "";
  if (base.includes("res.cloudinary.com/") && base.includes("/image/upload/")) {
    const transform = `f_auto,q_auto,c_fit,w_${size},h_${size}`;
    const injected = base.includes(`/image/upload/${transform}/`)
      ? base
      : base.replace("/image/upload/", `/image/upload/${transform}/`);
    if (version) {
      const sep = injected.includes("?") ? "&" : "?";
      return `${injected}${sep}v=${encodeURIComponent(String(version))}`;
    }
    return injected;
  }
  return base;
}

export function usePartnerBrandLogo(size = 256): string | null {
  const [logo, setLogo] = useState<CachedLogo | null>(memoryLogo);

  useEffect(() => {
    let cancelled = false;

    AsyncStorage.getItem(LOGO_CACHE_KEY)
      .then((raw) => {
        if (!raw || cancelled) return;
        const parsed = JSON.parse(raw) as CachedLogo;
        if (parsed?.url) {
          memoryLogo = parsed;
          setLogo(parsed);
        }
      })
      .catch(() => {});

    const unsub = onSnapshot(
      doc(db, "settings", "app"),
      (snap) => {
        if (cancelled || !snap.exists()) return;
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
          AsyncStorage.setItem(LOGO_CACHE_KEY, JSON.stringify(next)).catch(() => {});
        }
      },
      () => {},
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  if (!logo?.url) return null;
  return optimizeCloudinaryLogo(logo.url, size, logo.updatedAt);
}
