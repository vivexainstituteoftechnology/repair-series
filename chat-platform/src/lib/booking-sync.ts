import { FieldValue, type Transaction } from "firebase-admin/firestore";
import { getChatAdminDb } from "./firebase-admin";
import type { ConversationDoc, ParticipantInfo } from "./types";

export type SyncBookingChatInput = {
  bookingId: string;
  customerId: string;
  customerName?: string;
  customerPhone?: string;
  partnerId?: string | null;
  partnerName?: string;
  partnerPhone?: string;
  serviceName?: string;
  bookingStatus?: string;
};

export async function syncBookingConversation(
  input: SyncBookingChatInput,
): Promise<{ conversationId: string; previousPartnerRevoked: boolean }> {
  const bookingId = String(input.bookingId || "").trim();
  const customerId = String(input.customerId || "").trim();
  if (!bookingId || !customerId) {
    throw Object.assign(
      new Error("bookingId and customerId are required to sync chat."),
      { status: 400 },
    );
  }

  const db = getChatAdminDb();
  const convId = `booking_${bookingId}`;
  const convRef = db.doc(`conversations/${convId}`);
  const contactRef = db.doc(`privateContacts/${convId}`);
  const now = Date.now();
  const nextPartnerId = input.partnerId ? String(input.partnerId).trim() : null;

  let previousPartnerRevoked = false;

  await db.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(convRef);
    const prev = snap.exists ? (snap.data() as ConversationDoc) : null;
    const prevPartnerId = prev?.partnerId ? String(prev.partnerId).trim() : null;

    const revokedSet = new Set<string>(
      Array.isArray(prev?.revokedPartnerIds) ? prev.revokedPartnerIds : [],
    );

    const participantsMap: Record<string, ParticipantInfo> = {
      ...(prev?.participants || {}),
    };

    participantsMap[customerId] = {
      uid: customerId,
      role: "customer",
      name: String(input.customerName || prev?.customerName || "Customer").trim(),
      active: true,
      joinedAt: participantsMap[customerId]?.joinedAt || now,
    };

    if (prevPartnerId && prevPartnerId !== nextPartnerId) {
      previousPartnerRevoked = true;
      revokedSet.add(prevPartnerId);
      participantsMap[prevPartnerId] = {
        uid: prevPartnerId,
        role: "partner",
        name: participantsMap[prevPartnerId]?.name || "Partner",
        active: false,
        joinedAt: participantsMap[prevPartnerId]?.joinedAt || now,
        revokedAt: now,
      };
    }

    if (nextPartnerId) {
      revokedSet.delete(nextPartnerId);
      participantsMap[nextPartnerId] = {
        uid: nextPartnerId,
        role: "partner",
        name: String(input.partnerName || participantsMap[nextPartnerId]?.name || "Partner").trim(),
        active: true,
        joinedAt: participantsMap[nextPartnerId]?.joinedAt || now,
      };
    }

    const activeParticipantIds = Array.from(
      new Set([customerId, ...(nextPartnerId ? [nextPartnerId] : [])]),
    );

    const unreadCounts: Record<string, number> = {
      ...(prev?.unreadCounts || {}),
    };
    if (prevPartnerId && prevPartnerId !== nextPartnerId) {
      delete unreadCounts[prevPartnerId];
    }
    for (const pid of activeParticipantIds) {
      if (typeof unreadCounts[pid] !== "number") unreadCounts[pid] = 0;
    }

    const nextDoc: Partial<ConversationDoc> = {
      id: convId,
      type: "booking",
      bookingId,
      serviceName: String(input.serviceName || prev?.serviceName || "Repair Service").trim(),
      bookingStatus: String(input.bookingStatus || prev?.bookingStatus || "Assigned").trim(),
      status: prev?.status || "open",
      participantIds: activeParticipantIds,
      revokedPartnerIds: Array.from(revokedSet),
      customerId,
      customerName: participantsMap[customerId].name,
      partnerId: nextPartnerId,
      partnerName: nextPartnerId ? participantsMap[nextPartnerId].name : "",
      participants: participantsMap,
      unreadCounts,
      createdAt: prev?.createdAt || now,
      updatedAt: now,
    };

    if (!prev?.lastMessageAt) {
      nextDoc.lastMessageAt = now;
      nextDoc.lastMessageText = nextPartnerId
        ? `${participantsMap[nextPartnerId].name} is assigned to your booking.`
        : "Booking chat created.";
      nextDoc.lastMessageType = "system";
    }

    tx.set(convRef, nextDoc, { merge: true });

    tx.set(
      contactRef,
      {
        conversationId: convId,
        bookingId,
        customerId,
        customerName: participantsMap[customerId].name,
        customerPhone: String(input.customerPhone || "").trim() || null,
        partnerId: nextPartnerId,
        partnerName: nextPartnerId ? participantsMap[nextPartnerId].name : null,
        partnerPhone: nextPartnerId ? String(input.partnerPhone || "").trim() || null : null,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  });

  if (previousPartnerRevoked) {
    const sysRef = db.collection(`conversations/${convId}/messages`).doc();
    await sysRef.set({
      id: sysRef.id,
      conversationId: convId,
      senderId: "system",
      senderRole: "system",
      senderName: "Repair Series",
      type: "system",
      text: nextPartnerId
        ? `Technician assignment updated. Previous partner access has been revoked.`
        : `Technician was unassigned from this booking. Previous partner access has been revoked.`,
      createdAt: Date.now(),
      deliveredBy: [],
      readBy: [],
    });

    await db.collection("auditLogs").add({
      action: "partner_chat_access_revoked",
      conversationId: convId,
      bookingId,
      newPartnerId: nextPartnerId,
      createdAt: FieldValue.serverTimestamp(),
    }).catch(() => {});
  }

  return { conversationId: convId, previousPartnerRevoked };
}
