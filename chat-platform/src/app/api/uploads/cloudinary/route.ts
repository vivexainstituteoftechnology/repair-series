import { NextRequest } from "next/server";
import { chatOptions, jsonCors } from "@/lib/cors";
import { getChatAdminDb, hasChatAdminConfig } from "@/lib/firebase-admin";
import { assertActiveConversationAccess, requireChatCaller } from "@/lib/auth";
import { checkChatRateLimit } from "@/lib/rate-limit";
import { uploadChatMediaToCloudinary } from "@/lib/cloudinary";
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
    await checkChatRateLimit(caller.uid, "upload_media", 20, 60_000);

    const form = await req.formData();
    const conversationId = String(form.get("conversationId") || "").trim();
    const file = form.get("file");

    if (!conversationId || !(file instanceof File)) {
      return jsonCors(req, { error: "conversationId and media file are required." }, 400);
    }

    const db = getChatAdminDb();
    const convSnap = await db.doc(`conversations/${conversationId}`).get();
    if (!convSnap.exists) {
      return jsonCors(req, { error: "Conversation not found." }, 404);
    }
    const conv = { id: convSnap.id, ...(convSnap.data() as Omit<ConversationDoc, "id">) };
    assertActiveConversationAccess(caller, conv);

    const buffer = Buffer.from(await file.arrayBuffer());
    const uploaded = await uploadChatMediaToCloudinary({
      buffer,
      filename: file.name || `chat-media-${Date.now()}`,
      mimeType: file.type || "application/octet-stream",
      folder: `repair-series-chat/${conversationId}`,
    });

    return jsonCors(req, uploaded, 201);
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonCors(req, { error: (err as Error)?.message || "Media upload failed." }, status);
  }
}
