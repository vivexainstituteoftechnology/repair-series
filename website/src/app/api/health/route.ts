import { NextRequest } from "next/server";
import { apiOptions, jsonWithCors } from "@/lib/server/http";

export const runtime = "nodejs";
const BOOTED_AT = Date.now();

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Lightweight public liveness check for uptime monitors (Better Stack / UptimeRobot / Cronitor).
 * Does not touch Firestore or expose secrets.
 */
export async function GET(req: NextRequest) {
  const res = jsonWithCors(
    req,
    {
      ok: true,
      service: "repair-series-web-api",
      timestamp: new Date().toISOString(),
      uptimeSec: Math.floor((Date.now() - BOOTED_AT) / 1000),
      env: process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown",
    },
    { status: 200 },
  );
  res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  return res;
}
