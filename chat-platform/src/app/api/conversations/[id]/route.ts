import { NextRequest } from "next/server";
import { chatOptions, jsonCors } from "@/lib/cors";
import { getChatAdminDb, hasChatAdminConfig } from "@/lib/firebase-admin";
import { assertActiveConversationAccess, isSupportRole, requireChatCaller } from "@/lib/auth";
import type { ConversationDoc, TicketStatus } from "@/lib/types";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

const VALID_STATUSES: Set<TicketStatus> = new Set([
  "open",
  "assigned",
  "waiting",
  "resolved",
  "closed",
]);

export function OPTIONS(req: NextRequest) {
  return chatOptions(req);
}

export async function GET(req: NextRequest, { params }: Params) {
  if (!hasChatAdminConfig()) {
    return jsonCors(req, { error: "Chat platform not configured." }, 503);
  }
  try {
    const { id } = await params;
    const caller = await requireChatCaller(req);
    const db = getChatAdminDb();
    const snap = await db.doc(`conversations/${id}`).get();
    if (!snap.exists) {
      return jsonCors(req, { error: "Conversation not found." }, 404);
    }
    const conv = { id: snap.id, ...(snap.data() as Omit<ConversationDoc, "id">) };
    assertActiveConversationAccess(caller, conv);
    return jsonCors(req, { conversation: conv });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonCors(req, { error: (err as Error)?.message || "Failed to load conversation." }, status);
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  if (!hasChatAdminConfig()) {
    return jsonCors(req, { error: "Chat platform not configured." }, 503);
  }
  try {
    const { id } = await params;
    const caller = await requireChatCaller(req);
    const body = (await req.json().catch(() => ({}))) as { status?: TicketStatus };
    const nextStatus = body.status;
    if (!nextStatus || !VALID_STATUSES.has(nextStatus)) {
      return jsonCors(req, { error: "Invalid conversation status." }, 400);
    }

    const db = getChatAdminDb();
    const ref = db.doc(`conversations/${id}`);
    const snap = await ref.get();
    if (!snap.exists) {
      return jsonCors(req, { error: "Conversation not found." }, 404);
    }
    const conv = { id: snap.id, ...(snap.data() as Omit<ConversationDoc, "id">) };
    assertActiveConversationAccess(caller, conv);

    if (!isSupportRole(caller.role) && nextStatus !== "closed" && nextStatus !== "open") {
      return jsonCors(req, { error: "Only support staff can change ticket status to this state." }, 403);
    }

    await ref.update({
      status: nextStatus,
      updatedAt: Date.now(),
    });

    const sysRef = ref.collection("messages").doc();
    await sysRef.set({
      id: sysRef.id,
      conversationId: id,
      senderId: "system",
      senderRole: "system",
      senderName: "Repair Series",
      type: "system",
      text: `Ticket status changed to "${nextStatus}" by ${caller.name}.`,
      createdAt: Date.now(),
      deliveredBy: [],
      readBy: [],
    });

    return jsonCors(req, { ok: true, status: nextStatus });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonCors(req, { error: (err as Error)?.message || "Failed to update conversation." }, status);
  }
}
