import { NextRequest } from "next/server";
import type { QueryDocumentSnapshot, Transaction } from "firebase-admin/firestore";
import { chatOptions, jsonCors } from "@/lib/cors";
import { getChatAdminDb, hasChatAdminConfig } from "@/lib/firebase-admin";
import { assertActiveConversationAccess, isSupportRole, requireChatCaller } from "@/lib/auth";
import { checkChatRateLimit } from "@/lib/rate-limit";
import { dispatchMessageNotifications } from "@/lib/notifications";
import type { ConversationDoc, MessageDoc, MessageLocation, MessageType } from "@/lib/types";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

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
    const convSnap = await db.doc(`conversations/${id}`).get();
    if (!convSnap.exists) {
      return jsonCors(req, { error: "Conversation not found." }, 404);
    }
    const conv = { id: convSnap.id, ...(convSnap.data() as Omit<ConversationDoc, "id">) };
    assertActiveConversationAccess(caller, conv);

    const { searchParams } = new URL(req.url);
    const limitNum = Math.min(80, Math.max(10, Number(searchParams.get("limit")) || 40));
    const before = Number(searchParams.get("before") || 0);

    let q = db
      .collection(`conversations/${id}/messages`)
      .orderBy("createdAt", "desc")
      .limit(limitNum);

    if (before > 0 && Number.isFinite(before)) {
      q = q.where("createdAt", "<", before);
    }

    const msgSnap = await q.get();
    const messages = msgSnap.docs
      .map((d: QueryDocumentSnapshot) => ({ id: d.id, ...(d.data() as Omit<MessageDoc, "id">) }))
      .reverse();

    const presSnap = await db.collection(`conversations/${id}/presence`).get().catch(() => null);
    const presence = presSnap
      ? presSnap.docs.map((d: QueryDocumentSnapshot) => ({ uid: d.id, ...d.data() }))
      : [];

    return jsonCors(req, {
      conversation: conv,
      messages,
      presence,
      hasMore: msgSnap.docs.length >= limitNum,
    });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonCors(req, { error: (err as Error)?.message || "Could not load messages." }, status);
  }
}

export async function POST(req: NextRequest, { params }: Params) {
  if (!hasChatAdminConfig()) {
    return jsonCors(req, { error: "Chat platform not configured." }, 503);
  }

  try {
    const { id } = await params;
    const caller = await requireChatCaller(req);
    await checkChatRateLimit(caller.uid, "send_msg", 45, 60_000);

    const body = (await req.json().catch(() => ({}))) as {
      type?: MessageType;
      text?: string;
      mediaUrl?: string;
      mediaPublicId?: string;
      durationSec?: number;
      location?: MessageLocation;
      clientMessageId?: string;
    };

    const msgType: MessageType =
      body.type === "image" || body.type === "audio" || body.type === "location"
        ? body.type
        : "text";

    const cleanText = String(body.text || "").trim().slice(0, 4000);
    if (msgType === "text" && !cleanText) {
      return jsonCors(req, { error: "Message text cannot be empty." }, 400);
    }
    if ((msgType === "image" || msgType === "audio") && !String(body.mediaUrl || "").startsWith("https://")) {
      return jsonCors(req, { error: "Valid uploaded media URL is required." }, 400);
    }
    if (
      msgType === "location" &&
      (!body.location || !Number.isFinite(body.location.lat) || !Number.isFinite(body.location.lng))
    ) {
      return jsonCors(req, { error: "Valid latitude and longitude are required." }, 400);
    }

    const db = getChatAdminDb();
    const convRef = db.doc(`conversations/${id}`);
    const now = Date.now();
    let createdMessage!: MessageDoc;
    let updatedConv!: ConversationDoc;

    await db.runTransaction(async (tx: Transaction) => {
      const convSnap = await tx.get(convRef);
      if (!convSnap.exists) {
        throw Object.assign(new Error("Conversation not found."), { status: 404 });
      }
      const conv = { id: convSnap.id, ...(convSnap.data() as Omit<ConversationDoc, "id">) };
      assertActiveConversationAccess(caller, conv);

      if (conv.status === "closed") {
        throw Object.assign(new Error("This ticket is closed. Open a new support chat or reopen it."), {
          status: 409,
        });
      }

      const clientMsgId = String(body.clientMessageId || "").trim();
      const msgRef = clientMsgId
        ? convRef.collection("messages").doc(clientMsgId.replace(/[^a-zA-Z0-9_-]/g, "_"))
        : convRef.collection("messages").doc();

      if (clientMsgId) {
        const dup = await tx.get(msgRef);
        if (dup.exists) {
          createdMessage = { id: dup.id, ...(dup.data() as Omit<MessageDoc, "id">) };
          updatedConv = conv;
          return;
        }
      }

      const nextParticipantsList = new Set<string>(conv.participantIds || []);
      nextParticipantsList.add(caller.uid);
      const participantMap = { ...(conv.participants || {}) };
      participantMap[caller.uid] = {
        uid: caller.uid,
        role: caller.role,
        name: caller.name,
        active: true,
        joinedAt: participantMap[caller.uid]?.joinedAt || now,
      };

      const unreadCounts: Record<string, number> = { ...(conv.unreadCounts || {}) };
      for (const pid of nextParticipantsList) {
        if (pid === caller.uid) {
          unreadCounts[pid] = 0;
        } else {
          unreadCounts[pid] = (Number(unreadCounts[pid]) || 0) + 1;
        }
      }

      const preview =
        msgType === "image"
          ? "📷 Photo"
          : msgType === "audio"
            ? "🎙️ Voice message"
            : msgType === "location"
              ? `📍 ${body.location?.address || "Shared location"}`
              : cleanText;

      const nextStatus =
        conv.type === "booking"
          ? conv.status
          : isSupportRole(caller.role)
            ? "waiting"
            : conv.assignedSupportId
              ? "assigned"
              : "open";

      createdMessage = {
        id: msgRef.id,
        conversationId: id,
        senderId: caller.uid,
        senderRole: caller.role,
        senderName: caller.name,
        type: msgType,
        ...(cleanText ? { text: cleanText } : {}),
        ...(body.mediaUrl ? { mediaUrl: body.mediaUrl } : {}),
        ...(body.mediaPublicId ? { mediaPublicId: body.mediaPublicId } : {}),
        ...(typeof body.durationSec === "number" ? { durationSec: body.durationSec } : {}),
        ...(body.location ? { location: body.location } : {}),
        ...(clientMsgId ? { clientMessageId: clientMsgId } : {}),
        createdAt: now,
        deliveredBy: [caller.uid],
        readBy: [caller.uid],
      };

      updatedConv = {
        ...conv,
        status: nextStatus,
        participantIds: Array.from(nextParticipantsList),
        participants: participantMap,
        unreadCounts,
        ...(isSupportRole(caller.role) && !conv.assignedSupportId
          ? { assignedSupportId: caller.uid, assignedSupportName: caller.name }
          : {}),
        lastMessageAt: now,
        lastMessageText: preview.slice(0, 160),
        lastMessageType: msgType,
        lastSenderId: caller.uid,
        updatedAt: now,
      };

      tx.set(msgRef, createdMessage);
      tx.set(convRef, updatedConv, { merge: true });
    });

    const preview =
      msgType === "image"
        ? "Sent an image"
        : msgType === "audio"
          ? "Sent a voice message"
          : msgType === "location"
            ? "Shared a Google Maps location"
            : cleanText;

    void dispatchMessageNotifications({
      conversation: updatedConv,
      senderId: caller.uid,
      senderName: caller.name,
      previewText: preview,
    });

    return jsonCors(req, { message: createdMessage, conversation: updatedConv }, 201);
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonCors(req, { error: (err as Error)?.message || "Could not send message." }, status);
  }
}
