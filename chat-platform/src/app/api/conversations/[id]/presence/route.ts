import { NextRequest } from "next/server";
import { chatOptions, jsonCors } from "@/lib/cors";
import { getChatAdminDb, hasChatAdminConfig } from "@/lib/firebase-admin";
import { assertActiveConversationAccess, requireChatCaller } from "@/lib/auth";
import type { ConversationDoc } from "@/lib/types";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export function OPTIONS(req: NextRequest) {
  return chatOptions(req);
}

export async function POST(req: NextRequest, { params }: Params) {
  if (!hasChatAdminConfig()) {
    return jsonCors(req, { ok: false }, 200);
  }
  try {
    const { id } = await params;
    const caller = await requireChatCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      online?: boolean;
      typing?: boolean;
    };

    const db = getChatAdminDb();
    const convSnap = await db.doc(`conversations/${id}`).get();
    if (!convSnap.exists) {
      return jsonCors(req, { error: "Conversation not found." }, 404);
    }
    const conv = { id: convSnap.id, ...(convSnap.data() as Omit<ConversationDoc, "id">) };
    assertActiveConversationAccess(caller, conv);

    await db.doc(`conversations/${id}/presence/${caller.uid}`).set(
      {
        uid: caller.uid,
        name: caller.name,
        online: body.online !== false,
        typing: Boolean(body.typing),
        lastSeenAt: Date.now(),
      },
      { merge: true },
    );

    return jsonCors(req, { ok: true });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonCors(req, { error: (err as Error)?.message || "Presence update failed." }, status);
  }
}
