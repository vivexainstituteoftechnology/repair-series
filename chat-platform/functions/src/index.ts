import * as admin from "firebase-admin";
import { onDocumentCreated, onDocumentWritten } from "firebase-functions/v2/firestore";

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

/**
 * Fires when a message document is created inside any conversation.
 * Ensures unread counts & last-message previews stay synchronized even if
 * written directly from an authorized Firebase SDK client, and pushes notifications.
 */
export const onMessageCreated = onDocumentCreated(
  "conversations/{conversationId}/messages/{messageId}",
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const msg = snap.data() as {
      senderId?: string;
      senderName?: string;
      type?: string;
      text?: string;
      createdAt?: number;
      location?: { address?: string };
    };
    const conversationId = event.params.conversationId;
    const convRef = db.doc(`conversations/${conversationId}`);
    const convSnap = await convRef.get();
    if (!convSnap.exists) return;

    const conv = convSnap.data() as {
      type?: string;
      bookingId?: string;
      serviceName?: string;
      participantIds?: string[];
      lastMessageAt?: number;
    };

    const msgTime = Number(msg.createdAt || Date.now());
    const preview =
      msg.type === "image"
        ? "📷 Photo"
        : msg.type === "audio"
          ? "🎙️ Voice message"
          : msg.type === "location"
            ? `📍 ${msg.location?.address || "Shared location"}`
            : String(msg.text || "");

    if (!conv.lastMessageAt || msgTime > Number(conv.lastMessageAt)) {
      await convRef.set(
        {
          lastMessageAt: msgTime,
          lastMessageText: preview.slice(0, 160),
          lastMessageType: msg.type || "text",
          lastSenderId: msg.senderId || "system",
          updatedAt: Date.now(),
        },
        { merge: true },
      );
    }

    const recipients = (conv.participantIds || []).filter(
      (uid) => uid && uid !== msg.senderId,
    );
    if (recipients.length === 0) return;

    const snaps = await Promise.all(
      recipients.map((uid) => db.collection("pushTokens").where("uid", "==", uid).get()),
    );
    const tokens: string[] = [];
    for (const s of snaps) {
      for (const d of s.docs) {
        const tok = String(d.data()?.token || "").trim();
        if (tok && !tok.startsWith("ExponentPushToken[")) tokens.push(tok);
      }
    }
    if (tokens.length === 0) return;

    await admin.messaging().sendEachForMulticast({
      tokens: Array.from(new Set(tokens)),
      notification: {
        title: `${msg.senderName || "Repair Series"} · ${conv.serviceName || "Support Chat"}`,
        body: preview.slice(0, 120),
      },
      data: {
        conversationId,
        type: String(conv.type || "booking"),
        bookingId: String(conv.bookingId || ""),
      },
    });
  },
);

/**
 * Cleans up presence/typing indicators for partners evicted upon booking reassignment.
 */
export const onConversationParticipantUpdated = onDocumentWritten(
  "conversations/{conversationId}",
  async (event) => {
    const after = event.data?.after?.data() as
      | { revokedPartnerIds?: string[] }
      | undefined;
    if (!after?.revokedPartnerIds?.length) return;
    const conversationId = event.params.conversationId;
    await Promise.all(
      after.revokedPartnerIds.map((uid) =>
        db.doc(`conversations/${conversationId}/presence/${uid}`).delete().catch(() => null),
      ),
    );
  },
);
