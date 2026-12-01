import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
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
    return jsonCors(req, { error: "Chat platform not configured." }, 503);
  }

  try {
    const { id } = await params;
    const caller = await requireChatCaller(req);
    const db = getChatAdminDb();
    const convRef = db.doc(`conversations/${id}`);
    const convSnap = await convRef.get();
    if (!convSnap.exists) {
      return jsonCors(req, { error: "Conversation not found." }, 404);
    }
    const conv = { id: convSnap.id, ...(convSnap.data() as Omit<ConversationDoc, "id">) };
    assertActiveConversationAccess(caller, conv);

    await convRef.update({
      [`unreadCounts.${caller.uid}`]: 0,
    });

    const recentMsgs = await convRef
      .collection("messages")
      .orderBy("createdAt", "desc")
      .limit(35)
      .get();

    const batch = db.batch();
    let updated = 0;
    for (const d of recentMsgs.docs) {
      const data = d.data();
      const readBy = Array.isArray(data.readBy) ? data.readBy : [];
      if (!readBy.includes(caller.uid)) {
        batch.update(d.ref, {
          deliveredBy: FieldValue.arrayUnion(caller.uid),
          readBy: FieldValue.arrayUnion(caller.uid),
        });
        updated++;
      }
    }
    if (updated > 0) await batch.commit();

    return jsonCors(req, { ok: true, markedRead: updated });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonCors(req, { error: (err as Error)?.message || "Could not mark read." }, status);
  }
}
