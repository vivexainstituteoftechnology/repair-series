"use client";

type ErrorReportPayload = {
  message: string;
  stack?: string;
  route?: string;
  errorCode?: string;
  severity?: "warn" | "error";
  app?: string;
  platform?: string;
  uid?: string | null;
};

let recentFingerprints = new Map<string, number>();
const DEDUP_WINDOW_MS = 15_000;

function getApiBase(): string {
  if (typeof window !== "undefined") {
    const capBase = process.env.NEXT_PUBLIC_API_BASE_URL || "";
    if (capBase && window.location.protocol === "capacitor:") {
      return capBase.replace(/\/+$/, "");
    }
  }
  return "";
}

export function reportClientError(payload: ErrorReportPayload): void {
  if (typeof window === "undefined") return;
  const msg = String(payload.message || "Unknown error").slice(0, 600);
  const route = payload.route || window.location.pathname || "/";
  const fingerprint = `${route}::${msg.slice(0, 120)}`;
  const now = Date.now();
  const last = recentFingerprints.get(fingerprint);
  if (last && now - last < DEDUP_WINDOW_MS) return;
  recentFingerprints.set(fingerprint, now);
  if (recentFingerprints.size > 50) {
    recentFingerprints = new Map(Array.from(recentFingerprints.entries()).slice(-25));
  }

  const body = JSON.stringify({
    app: payload.app || "website",
    platform:
      payload.platform ||
      (window.location.protocol === "capacitor:" ? "capacitor-android" : "web"),
    route,
    uid: payload.uid || null,
    severity: payload.severity || "error",
    errorCode: payload.errorCode || undefined,
    message: msg,
    stack: payload.stack ? String(payload.stack).slice(0, 2000) : undefined,
  });

  const url = `${getApiBase()}/api/telemetry/error`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: controller.signal,
      keepalive: true,
    })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
  } catch {
    /* never throw from telemetry */
  }
}
