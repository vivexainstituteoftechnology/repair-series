import { NextRequest } from "next/server";
import type { QueryDocumentSnapshot } from "firebase-admin/firestore";
import { chatOptions, jsonCors } from "@/lib/cors";
import { getChatAdminDb, hasChatAdminConfig } from "@/lib/firebase-admin";
import { isSupportRole, requireChatCaller } from "@/lib/auth";
import { findSupportCategory } from "@/lib/categories";
import type { ConversationDoc, ConversationType } from "@/lib/types";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return chatOptions(req);
}

export async function GET(req: NextRequest) {
  if (!hasChatAdminConfig()) {
    return jsonCors(
      req,
      { error: "Chat platform is not configured yet.", code: "CHAT_NOT_CONFIGURED" },
      503,
    );
  }

  try {
    const caller = await requireChatCaller(req);
    const { searchParams } = new URL(req.url);
    const typeFilter = searchParams.get("type");
    const statusFilter = searchParams.get("status");
    const bookingIdFilter = searchParams.get("bookingId");
    const scope = searchParams.get("scope"); // "support_console" for support/admin queue

    const db = getChatAdminDb();
    let rows: ConversationDoc[] = [];

    if (scope === "support_console" && isSupportRole(caller.role)) {
      const snap = await db
        .collection("conversations")
        .orderBy("lastMessageAt", "desc")
        .limit(80)
        .get();
      rows = snap.docs.map((d: QueryDocumentSnapshot) => ({
        id: d.id,
        ...(d.data() as Omit<ConversationDoc, "id">),
      }));
    } else {
      const snap = await db
        .collection("conversations")
        .where("participantIds", "array-contains", caller.uid)
        .limit(60)
        .get();
      rows = snap.docs
        .map((d: QueryDocumentSnapshot) => ({
          id: d.id,
          ...(d.data() as Omit<ConversationDoc, "id">),
        }))
        .filter((c: ConversationDoc) => !(c.revokedPartnerIds || []).includes(caller.uid))
        .sort(
          (a: ConversationDoc, b: ConversationDoc) =>
            Number(b.lastMessageAt || 0) - Number(a.lastMessageAt || 0),
        );
    }

    if (typeFilter) rows = rows.filter((r) => r.type === typeFilter);
    if (statusFilter) rows = rows.filter((r) => r.status === statusFilter);
    if (bookingIdFilter) rows = rows.filter((r) => r.bookingId === bookingIdFilter);

    return jsonCors(req, { conversations: rows, caller });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonCors(req, { error: (err as Error)?.message || "Failed to list chats." }, status);
  }
}

export async function POST(req: NextRequest) {
  if (!hasChatAdminConfig()) {
    return jsonCors(
      req,
      { error: "Chat platform is not configured yet.", code: "CHAT_NOT_CONFIGURED" },
      503,
    );
  }

  try {
    const caller = await requireChatCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      type?: ConversationType;
      category?: string;
      bookingId?: string;
      initialMessage?: string;
    };

    const type: ConversationType =
      body.type === "partner_support" || caller.role === "partner"
        ? "partner_support"
        : "customer_support";

    const cat = findSupportCategory(type, body.category);
    const now = Date.now();
    const db = getChatAdminDb();

    // Check if user already has an open/assigned/waiting ticket in the same category & type
    const existingSnap = await db
      .collection("conversations")
      .where("participantIds", "array-contains", caller.uid)
      .limit(20)
      .get();

    const activeExisting = existingSnap.docs
      .map((d: QueryDocumentSnapshot) => d.data() as ConversationDoc)
      .find(
        (c: ConversationDoc) =>
          c.type === type &&
          c.category === cat.id &&
          ["open", "assigned", "waiting"].includes(c.status),
      );

    if (activeExisting) {
      return jsonCors(req, { conversation: activeExisting, reused: true });
    }

    const convRef = db.collection("conversations").doc();
    const firstMsg = String(body.initialMessage || "").trim().slice(0, 4000);
    const convDoc: ConversationDoc = {
      id: convRef.id,
      type,
      ...(body.bookingId ? { bookingId: String(body.bookingId).trim() } : {}),
      category: cat.id,
      categoryLabel: cat.label,
      status: "open",
      participantIds: [caller.uid],
      participants: {
        [caller.uid]: {
          uid: caller.uid,
          role: caller.role,
          name: caller.name,
          active: true,
          joinedAt: now,
        },
      },
      unreadCounts: {
        [caller.uid]: 0,
      },
      ...(type === "customer_support"
        ? { customerId: caller.uid, customerName: caller.name }
        : { partnerId: caller.uid, partnerName: caller.name }),
      lastMessageAt: now,
      lastMessageText: firstMsg || `${cat.label} support ticket opened`,
      lastMessageType: firstMsg ? "text" : "system",
      lastSenderId: firstMsg ? caller.uid : "system",
      createdAt: now,
      updatedAt: now,
    };

    await convRef.set(convDoc);

    const sysRef = convRef.collection("messages").doc();
    await sysRef.set({
      id: sysRef.id,
      conversationId: convRef.id,
      senderId: "system",
      senderRole: "system",
      senderName: "Repair Series Support",
      type: "system",
      text: `Ticket opened under "${cat.label}". ${cat.slaHint}.`,
      createdAt: now,
      deliveredBy: [caller.uid],
      readBy: [caller.uid],
    });

    if (firstMsg) {
      const mRef = convRef.collection("messages").doc();
      await mRef.set({
        id: mRef.id,
        conversationId: convRef.id,
        senderId: caller.uid,
        senderRole: caller.role,
        senderName: caller.name,
        type: "text",
        text: firstMsg,
        createdAt: now + 1,
        deliveredBy: [caller.uid],
        readBy: [caller.uid],
      });
    }

    return jsonCors(req, { conversation: convDoc, reused: false }, 201);
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonCors(req, { error: (err as Error)?.message || "Could not open support chat." }, status);
  }
}
