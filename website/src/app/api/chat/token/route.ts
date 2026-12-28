import { NextRequest } from "next/server";
import { apiOptions, jsonWithCors } from "@/lib/server/http";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/** Retired legacy external chat-platform SSO token endpoint (replaced by in-project /api/support-chat/*). */
export async function POST(req: NextRequest) {
  return jsonWithCors(
    req,
    { error: "External chat bridge is retired. Use in-project /api/support-chat/messages." },
    { status: 410 },
  );
}

export async function GET(req: NextRequest) {
  return jsonWithCors(
    req,
    { error: "External chat bridge is retired. Use in-project /api/support-chat/messages." },
    { status: 410 },
  );
}
