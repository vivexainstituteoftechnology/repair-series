import { NextRequest } from "next/server";
import {
  getAdminCredentialDiagnostics,
  probeAdminFirestore,
} from "@/lib/firebase/admin";
import { diagnosticsForHealth } from "@/lib/firebase/adminErrors";
import { tryInternalAuth } from "@/lib/server/auth";
import { withPromiseTimeout } from "@/lib/server/fetchWithTimeout";
import { apiOptions, jsonWithCors } from "@/lib/server/http";
import { createRouteLogger } from "@/lib/server/logger";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Server ops & deep uptime readiness probe.
 * Requires NOTIFY_INTERNAL_SECRET / CRON_SECRET bearer token.
 * Never exposes private keys or service account JSON.
 */
export async function GET(req: NextRequest) {
  const log = createRouteLogger("/api/health/firebase-admin", req.headers.get("x-request-id"));
  const internal = tryInternalAuth(req);
  if (!internal) {
    log.warn("Unauthorized health probe attempt", { errorCode: "UNAUTHORIZED" });
    return jsonWithCors(req, { error: "Not allowed" }, { status: 401 });
  }

  const probeStart = Date.now();
  const diag = getAdminCredentialDiagnostics();
  let probe: Awaited<ReturnType<typeof probeAdminFirestore>> | null = null;
  let probeError = "";
  let probeCode = "";

  try {
    probe = await withPromiseTimeout(probeAdminFirestore(), 6_000, "Firestore health probe");
  } catch (err) {
    const e = err as Error & { code?: string };
    probeError = String(e?.message || "probe failed").slice(0, 200);
    probeCode = String(e?.code || "PROBE_FAILED");
  }

  const ok = probe?.ok === true;
  const durationMs = Date.now() - probeStart;

  if (ok) {
    log.info("Health probe OK", { durationMs });
  } else {
    log.error("Health probe FAILED", {
      durationMs,
      errorCode: probeCode || "FIRESTORE_PROBE_FAILED",
      meta: { probeError: probeError || probe?.message },
    });
  }

  const res = jsonWithCors(
    req,
    {
      ok,
      requestId: log.requestId,
      latencyMs: durationMs,
      timestamp: new Date().toISOString(),
      diagnostics: diagnosticsForHealth(diag),
      firestoreProbe: probe || { ok: false, message: probeError || "not run", code: probeCode },
      vercelEnv: process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown",
    },
    { status: ok ? 200 : 503 },
  );
  res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  res.headers.set("x-request-id", log.requestId);
  return res;
}
