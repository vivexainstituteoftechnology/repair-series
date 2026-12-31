import { unstable_cache } from "next/cache";
import { getAdminDb } from "@/lib/firebase/admin";

export type ServerBrandLogo = {
  url: string;
  updatedAt: string | number | null;
};

function normalizeUpdatedAt(raw: unknown): string | number | null {
  if (raw == null) return null;
  if (typeof raw === "number" || typeof raw === "string") return raw;
  if (typeof raw === "object") {
    const maybe = raw as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof maybe.toMillis === "function") {
      try {
        return maybe.toMillis();
      } catch {
        return null;
      }
    }
    if (typeof maybe.seconds === "number") return maybe.seconds * 1000;
    if (typeof maybe._seconds === "number") return maybe._seconds * 1000;
  }
  return null;
}

const fetchCustomerLogoUncached = async (): Promise<ServerBrandLogo> => {
  try {
    const db = getAdminDb();
    const appSnap = await db.doc("settings/app").get();
    const appCfg = appSnap.exists ? (appSnap.data() as Record<string, unknown>) : {};
    const rawLogos =
      appCfg.logos && typeof appCfg.logos === "object"
        ? (appCfg.logos as Record<string, { url?: unknown; updatedAt?: unknown } | undefined>)
        : {};

    let url = String(
      rawLogos.customer?.url || appCfg.customerLogoUrl || appCfg.brandLogoUrl || "",
    ).trim();
    let updatedAt = normalizeUpdatedAt(
      rawLogos.customer?.updatedAt ?? appCfg.brandLogoUpdatedAt ?? null,
    );

    if (!url) {
      const genSnap = await db.doc("settings/general").get();
      if (genSnap.exists) {
        const genCfg = genSnap.data() as Record<string, unknown>;
        url = String(genCfg.brandLogoUrl || "").trim();
        updatedAt = normalizeUpdatedAt(genCfg.brandLogoUpdatedAt ?? null);
      }
    }

    return { url, updatedAt };
  } catch {
    return { url: "", updatedAt: null };
  }
};

/**
 * Lightweight server-cached customer brand logo read (60s ISR cache).
 * Fails closed to an empty URL so static builds without admin credentials never break.
 */
export const getServerCustomerBrandLogo = unstable_cache(
  fetchCustomerLogoUncached,
  ["rs-customer-brand-logo-v1"],
  { revalidate: 60 },
);
