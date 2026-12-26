import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireApiCaller, requireAdminOrInternal } from "@/lib/server/auth";
import { apiOptions, jsonWithCors } from "@/lib/server/http";
import { createRouteLogger } from "@/lib/server/logger";
import { enforceRateLimit } from "@/lib/server/rateLimit";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Public telemetry endpoint for React Error Boundaries, unhandled rejections,
 * and client API 5xx failures. Persists sanitized reports into `errorLogs`.
 */
export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    bucket: "telemetry-error",
    limit: 30,
    windowMs: 60_000,
  });
  if (limited) return limited;

  const log = createRouteLogger("/api/telemetry/error", req.headers.get("x-request-id"));

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const message = String(body.message || "Unknown error").slice(0, 600);
    const app = String(body.app || "website").slice(0, 40);
    const route = String(body.route || "").slice(0, 200);
    const stack = String(body.stack || "").slice(0, 2000);
    const errorCode = String(body.errorCode || body.code || "").slice(0, 80);
    const severity = body.severity === "warn" ? "warn" : "error";
    const uid = body.uid ? String(body.uid).slice(0, 128) : null;
    const platform = String(body.platform || "web").slice(0, 40);

    log[severity](`[telemetry:${app}] ${message}`, {
      uid,
      errorCode: errorCode || "CLIENT_ERROR",
      meta: { route, platform },
    });

    const db = getAdminDb();
    await db.collection("errorLogs").add({
      app,
      platform,
      route,
      uid,
      severity,
      errorCode: errorCode || null,
      message,
      stack: stack || null,
      requestId: log.requestId,
      userAgent: String(req.headers.get("user-agent") || "").slice(0, 240),
      createdAt: FieldValue.serverTimestamp(),
      createdAtIso: new Date().toISOString(),
    });

    return jsonWithCors(req, { ok: true, requestId: log.requestId }, { status: 201 });
  } catch (err) {
    log.error("Failed to record telemetry error", {
      errorCode: "TELEMETRY_WRITE_FAILED",
      meta: { reason: String((err as Error)?.message || err).slice(0, 200) },
    });
    return jsonWithCors(req, { ok: false, error: "Could not record error" }, { status: 500 });
  }
}

/**
 * Admin-only listing of recent client/backend errors for dashboard visibility.
 */
export async function GET(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    requireAdminOrInternal(caller);
    const { searchParams } = new URL(req.url);
    const limit = Math.min(100, Math.max(10, Number(searchParams.get("limit") || 40)));
    const db = getAdminDb();
    const snap = await db
      .collection("errorLogs")
      .orderBy("createdAt", "desc")
      .limit(limit)
      .get();

    const rows = snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    }));
    return jsonWithCors(req, { ok: true, rows }, { status: 200 });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { ok: false, error: String((err as Error)?.message || "Failed to load errorLogs") },
      { status },
    );
  }
}
