import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors } from "@/lib/server/http";
import { createRouteLogger } from "@/lib/server/logger";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

const DEFAULT_FEATURE_FLAGS = {
  wallPanel: true,
  chat: true,
  onlineVisitOnly: true,
  promoBanners: true,
  partnerOtpFallback: true,
  dynamicLogo: true,
};

/**
 * Cached public settings endpoint returning dynamic brand logo + feature flags.
 * Enables browser/CDN SWR caching (`stale-while-revalidate`).
 */
export async function GET(req: NextRequest) {
  const log = createRouteLogger("/api/settings/public", req.headers.get("x-request-id"));
  try {
    const db = getAdminDb();
    const [generalSnap, appSnap, flagsSnap] = await Promise.all([
      db.doc("settings/general").get(),
      db.doc("settings/app").get(),
      db.doc("settings/featureFlags").get(),
    ]);

    const general = generalSnap.exists ? (generalSnap.data() as Record<string, unknown>) : {};
    const appCfg = appSnap.exists ? (appSnap.data() as Record<string, unknown>) : {};
    const rawFlags = flagsSnap.exists ? (flagsSnap.data() as Record<string, unknown>) : {};

    const rawLogos = (appCfg.logos && typeof appCfg.logos === "object"
      ? appCfg.logos
      : {}) as Record<string, { url?: unknown; updatedAt?: unknown } | undefined>;

    const customerLogoUrl = String(
      rawLogos.customer?.url || appCfg.customerLogoUrl || appCfg.brandLogoUrl || general.brandLogoUrl || "",
    ).trim();
    const customerLogoUpdatedAt =
      rawLogos.customer?.updatedAt ?? appCfg.brandLogoUpdatedAt ?? general.brandLogoUpdatedAt ?? null;
    const adminLogoUrl = String(rawLogos.admin?.url || appCfg.adminLogoUrl || "").trim();
    const adminLogoUpdatedAt = rawLogos.admin?.updatedAt ?? null;
    const partnerLogoUrl = String(rawLogos.partner?.url || appCfg.partnerLogoUrl || "").trim();
    const partnerLogoUpdatedAt = rawLogos.partner?.updatedAt ?? null;

    const brandLogoUrl = customerLogoUrl;
    const brandLogoUpdatedAt = customerLogoUpdatedAt;

    const featureFlags: Record<string, boolean> = { ...DEFAULT_FEATURE_FLAGS };
    for (const [k, v] of Object.entries(rawFlags)) {
      if (typeof v === "boolean") featureFlags[k] = v;
    }

    log.info("Served public settings", {
      meta: { hasBrandLogo: Boolean(brandLogoUrl) },
    });

    const rawLauncher = (appCfg.launcherIcons && typeof appCfg.launcherIcons === "object"
      ? appCfg.launcherIcons
      : {}) as Record<string, unknown>;
    const validPreset = (v: unknown) => {
      const s = String(v || "default").trim().toLowerCase();
      return s === "diwali" || s === "xmas" || s === "republic_day" ? s : "default";
    };
    const launcherIcons = {
      customer: validPreset(rawLauncher.customer),
      updatedAt: rawLauncher.updatedAt ?? null,
    };

    const rawFeedback = (appCfg.postBookingFeedback && typeof appCfg.postBookingFeedback === "object"
      ? appCfg.postBookingFeedback
      : {}) as Record<string, unknown>;
    const rawDelay = Number(rawFeedback.delayMinutes);
    const postBookingFeedback = {
      enabled: rawFeedback.enabled !== false,
      formUrl: String(rawFeedback.formUrl || "https://forms.gle/VJU5mk8V69bfe4yv7").trim(),
      delayMinutes: Number.isFinite(rawDelay) && rawDelay >= 1 && rawDelay <= 60 ? Math.round(rawDelay) : 3,
    };

    const res = jsonWithCors(
      req,
      {
        ok: true,
        brandLogoUrl: brandLogoUrl || null,
        brandLogoUpdatedAt,
        logos: {
          customer: { url: customerLogoUrl || null, updatedAt: customerLogoUpdatedAt },
          admin: { url: adminLogoUrl || null, updatedAt: adminLogoUpdatedAt },
          partner: { url: partnerLogoUrl || null, updatedAt: partnerLogoUpdatedAt },
        },
        launcherIcons,
        postBookingFeedback,
        featureFlags,
      },
      { status: 200 },
    );
    res.headers.set("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
    res.headers.set("x-request-id", log.requestId);
    return res;
  } catch (err) {
    log.error("Failed to load public settings", {
      errorCode: "PUBLIC_SETTINGS_FAILED",
      meta: { reason: String((err as Error)?.message || err).slice(0, 200) },
    });
    const res = jsonWithCors(
      req,
      {
        ok: false,
        brandLogoUrl: null,
        brandLogoUpdatedAt: null,
        featureFlags: DEFAULT_FEATURE_FLAGS,
      },
      { status: 503 },
    );
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
