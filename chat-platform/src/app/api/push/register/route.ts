import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { chatOptions, jsonCors } from "@/lib/cors";
import { getChatAdminDb, hasChatAdminConfig } from "@/lib/firebase-admin";
import { requireChatCaller } from "@/lib/auth";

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
    const body = (await req.json().catch(() => ({}))) as {
      token?: string;
      platform?: string;
    };
    const token = String(body.token || "").trim();
    if (!token) {
      return jsonCors(req, { error: "Push token is required." }, 400);
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex").slice(0, 24);
    const db = getChatAdminDb();
    await db.doc(`pushTokens/${caller.uid}_${tokenHash}`).set(
      {
        uid: caller.uid,
        role: caller.role,
        token,
        platform: String(body.platform || "web"),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

    return jsonCors(req, { ok: true });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonCors(req, { error: (err as Error)?.message || "Push registration failed." }, status);
  }
}
