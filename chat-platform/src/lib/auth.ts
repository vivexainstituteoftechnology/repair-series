import { NextRequest } from "next/server";
import { getChatAdminAuth, getChatAdminDb } from "./firebase-admin";
import type { ChatRole, ConversationDoc } from "./types";

export type ChatCaller = {
  uid: string;
  role: ChatRole;
  name: string;
};

export function extractBearer(req: NextRequest): string {
  const raw = req.headers.get("authorization") || req.headers.get("Authorization") || "";
  const m = /^Bearer\s+(.+)$/i.exec(raw.trim());
  return m?.[1]?.trim() || "";
}

export function isSupportRole(role: string): boolean {
  return role === "support" || role === "admin";
}

export async function requireChatCaller(req: NextRequest): Promise<ChatCaller> {
  const token = extractBearer(req);
  if (!token) {
    throw Object.assign(new Error("Chat authentication required."), { status: 401 });
  }

  const adminAuth = getChatAdminAuth();
  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch {
    throw Object.assign(new Error("Invalid or expired chat session token."), { status: 401 });
  }

  const uid = String(decoded.uid || "").trim();
  if (!uid) {
    throw Object.assign(new Error("Invalid chat user identity."), { status: 401 });
  }

  const claimRole = String((decoded as { role?: string }).role || "customer") as ChatRole;
  const db = getChatAdminDb();
  const userSnap = await db.doc(`chatUsers/${uid}`).get().catch(() => null);
  const profile = userSnap?.exists ? (userSnap.data() as Record<string, unknown>) : {};

  return {
    uid,
    role: (String(profile.role || claimRole || "customer") as ChatRole),
    name: String(profile.name || decoded.name || "User"),
  };
}

export function assertActiveConversationAccess(
  caller: ChatCaller,
  conv: ConversationDoc,
): void {
  if (isSupportRole(caller.role)) return;

  const isMember =
    Array.isArray(conv.participantIds) && conv.participantIds.includes(caller.uid);
  const isRevoked =
    Array.isArray(conv.revokedPartnerIds) && conv.revokedPartnerIds.includes(caller.uid);

  if (!isMember || isRevoked) {
    throw Object.assign(
      new Error("You no longer have permission to access this conversation."),
      { status: 403, code: "CHAT_ACCESS_REVOKED" },
    );
  }
}
