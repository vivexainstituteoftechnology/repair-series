import { getChatAdminApp, getChatAdminDb } from "./firebase-admin";
import { getMessaging } from "firebase-admin/messaging";
import type { ConversationDoc } from "./types";

export async function dispatchMessageNotifications(params: {
  conversation: ConversationDoc;
  senderId: string;
  senderName: string;
  previewText: string;
}): Promise<void> {
  const { conversation, senderId, senderName, previewText } = params;
  const recipientIds = (conversation.participantIds || []).filter((uid) => uid && uid !== senderId);
  if (recipientIds.length === 0) return;

  const db = getChatAdminDb();
  const tokenDocs = await Promise.all(
    recipientIds.map((uid) =>
      db.collection("pushTokens").where("uid", "==", uid).get().catch(() => null),
    ),
  );

  const fcmTokens: string[] = [];
  const expoTokens: string[] = [];

  for (const snap of tokenDocs) {
    if (!snap || snap.empty) continue;
    for (const d of snap.docs) {
      const data = d.data();
      const tok = String(data.token || "").trim();
      if (!tok) continue;
      if (tok.startsWith("ExponentPushToken[") || tok.startsWith("ExpoPushToken[")) {
        expoTokens.push(tok);
      } else {
        fcmTokens.push(tok);
      }
    }
  }

  const title =
    conversation.type === "booking"
      ? `${senderName} · ${conversation.serviceName || "Booking Chat"}`
      : `${senderName} · Repair Series Support`;

  if (fcmTokens.length > 0) {
    try {
      const messaging = getMessaging(getChatAdminApp());
      await messaging.sendEachForMulticast({
        tokens: Array.from(new Set(fcmTokens)),
        notification: {
          title,
          body: previewText.slice(0, 120),
        },
        data: {
          conversationId: conversation.id,
          type: conversation.type,
          bookingId: conversation.bookingId || "",
        },
      });
    } catch {
      // Non-blocking push fallback
    }
  }

  if (expoTokens.length > 0) {
    try {
      const messages = Array.from(new Set(expoTokens)).map((to) => ({
        to,
        sound: "default",
        title,
        body: previewText.slice(0, 120),
        data: {
          conversationId: conversation.id,
          type: conversation.type,
          bookingId: conversation.bookingId || "",
        },
      }));
      await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(messages),
      });
    } catch {
      // Non-blocking push fallback
    }
  }
}
