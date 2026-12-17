import { NextRequest } from "next/server";
import { requireApiCaller } from "@/lib/server/auth";
import { assertAdminPanelCaller } from "@/lib/server/adminAccess";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { executeBroadcast } from "@/lib/notifications/admin-notify";

export const runtime = "nodejs";
export const maxDuration = 60;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    await assertAdminPanelCaller(caller);

    const body = (await req.json().catch(() => ({}))) as {
      broadcastId?: string;
      title?: string;
      body?: string;
      segmentNote?: string;
      audience?: "customers" | "partners" | "all";
      link?: string;
    };

    const audience =
      body.audience === "customers" || body.audience === "partners" || body.audience === "all"
        ? body.audience
        : "all";

    const result = await executeBroadcast({
      broadcastId: body.broadcastId ? String(body.broadcastId).trim() : undefined,
      title: String(body.title || ""),
      body: String(body.body || ""),
      segmentNote: body.segmentNote ? String(body.segmentNote) : undefined,
      audience,
      link: body.link ? String(body.link) : undefined,
      adminUid: caller.uid,
    });

    return jsonWithCors(req, result);
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Broadcast delivery failed") },
      { status },
    );
  }
}
