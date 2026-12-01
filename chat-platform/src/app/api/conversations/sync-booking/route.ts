import { NextRequest } from "next/server";
import { chatOptions, jsonCors } from "@/lib/cors";
import { hasChatAdminConfig } from "@/lib/firebase-admin";
import { verifyChatAssertion } from "@/lib/sso";
import { syncBookingConversation, type SyncBookingChatInput } from "@/lib/booking-sync";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return chatOptions(req);
}

export async function POST(req: NextRequest) {
  if (!hasChatAdminConfig()) {
    return jsonCors(
      req,
      { error: "Chat platform is not configured.", code: "CHAT_NOT_CONFIGURED" },
      503,
    );
  }

  try {
    const signature = req.headers.get("x-chat-signature") || "";
    const claims = verifyChatAssertion(signature);
    if (claims.role !== "admin" && claims.role !== "support") {
      return jsonCors(req, { error: "Forbidden." }, 403);
    }

    const body = (await req.json()) as SyncBookingChatInput;
    const result = await syncBookingConversation(body);
    return jsonCors(req, { ok: true, ...result });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonCors(req, { error: (err as Error)?.message || "Booking sync failed." }, status);
  }
}
