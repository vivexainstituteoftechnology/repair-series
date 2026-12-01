import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { chatOptions, jsonCors } from "@/lib/cors";
import { getChatAdminDb, hasChatAdminConfig } from "@/lib/firebase-admin";
import { isSupportRole, requireChatCaller } from "@/lib/auth";
import type { ConversationDoc } from "@/lib/types";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return chatOptions(req);
}

export async function POST(req: NextRequest) {
  if (!hasChatAdminConfig()) {
    return jsonCors(req, { error: "Chat platform not configured." }, 503);
  }

  try {
    const caller = await requireChatCaller(req);
    if (!isSupportRole(caller.role)) {
      return jsonCors(req, { error: "Only Support or Admin users can assign tickets." }, 403);
    }

    const body = (await req.json().catch(() => ({}))) as {
      conversationId?: string;
      agentId?: string;
      agentName?: string;
    };
    const conversationId = String(body.conversationId || "").trim();
    if (!conversationId) {
      return jsonCors(req, { error: "conversationId is required." }, 400);
    }

    const targetUid = String(body.agentId || caller.uid).trim();
    const targetName = String(body.agentName || caller.name || "Support Agent").trim();
    const db = getChatAdminDb();
    const ref = db.doc(`conversations/${conversationId}`);
    const snap = await ref.get();
    if (!snap.exists) {
      return jsonCors(req, { error: "Conversation not found." }, 404);
    }

    const conv = snap.data() as ConversationDoc;
    const participants = { ...(conv.participants || {}) };
    participants[targetUid] = {
      uid: targetUid,
      role: "support",
      name: targetName,
      active: true,
      joinedAt: participants[targetUid]?.joinedAt || Date.now(),
    };

    await ref.update({
      assignedSupportId: targetUid,
      assignedSupportName: targetName,
      status: conv.status === "open" ? "assigned" : conv.status,
      participantIds: FieldValue.arrayUnion(targetUid),
      participants,
      updatedAt: Date.now(),
    });

    return jsonCors(req, {
      ok: true,
      assignedSupportId: targetUid,
      assignedSupportName: targetName,
    });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonCors(req, { error: (err as Error)?.message || "Ticket assignment failed." }, status);
  }
}
