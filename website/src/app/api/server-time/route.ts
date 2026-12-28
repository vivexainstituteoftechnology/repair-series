import { NextRequest } from "next/server";
import { apiOptions, jsonWithCors } from "@/lib/server/http";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Returns authoritative server time (UTC ms + ISO + IST timezone) so clients
 * never depend solely on the device clock for time-gated actions.
 */
export async function GET(req: NextRequest) {
  const nowMs = Date.now();
  const res = jsonWithCors(req, {
    ok: true,
    nowMs,
    iso: new Date(nowMs).toISOString(),
    timezone: "Asia/Kolkata",
  });
  res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  return res;
}
