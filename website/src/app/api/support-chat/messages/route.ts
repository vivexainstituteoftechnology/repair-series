import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireApiCaller, requireAdminOrInternal } from "@/lib/server/auth";
import { apiOptions, jsonWithCors } from "@/lib/server/http";
import { createRouteLogger } from "@/lib/server/logger";
import { enforceRateLimit } from "@/lib/server/rateLimit";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

async function canAccessConversation(
  db: ReturnType<typeof getAdminDb>,
  convId: string,
  caller: { uid: string; role: string },
  bookingId?: string,
): Promise<{ allowed: boolean; exists: boolean; participantIds: string[] }> {
  const isAdmin = caller.role === "admin" || caller.role === "internal";
  const snap = await db.doc(`supportConversations/${convId}`).get();
  if (snap.exists) {
    const data = (snap.data() || {}) as Record<string, unknown>;
    const participants = Array.isArray(data.participantIds)
      ? data.participantIds.map((p) => String(p))
      : [];
    return {
      allowed: isAdmin || participants.includes(caller.uid),
      exists: true,
      participantIds: participants,
    };
  }

  // Allow creator for their own deterministic conversation ID
  if (
    isAdmin ||
    convId === `customer_support_${caller.uid}` ||
    convId === `partner_support_${caller.uid}`
  ) {
    return { allowed: true, exists: false, participantIds: [caller.uid] };
  }

  if (convId.startsWith("booking_") || bookingId) {
    const bId = bookingId || convId.replace(/^booking_/, "");
    const bSnap = await db.doc(`bookings/${bId}`).get();
    if (bSnap.exists) {
      const b = (bSnap.data() || {}) as Record<string, unknown>;
      const participants = [
        b.customerId ? String(b.customerId) : "",
        b.technicianId ? String(b.technicianId) : "",
      ].filter(Boolean);
      return {
        allowed: isAdmin || participants.includes(caller.uid),
        exists: false,
        participantIds: Array.from(new Set([...participants, caller.uid])),
      };
    }
  }

  return { allowed: false, exists: false, participantIds: [] };
}

export async function GET(req: NextRequest) {
  const log = createRouteLogger("/api/support-chat/messages", req.headers.get("x-request-id"));
  try {
    const caller = await requireApiCaller(req);
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get("mode") || "messages";
    const db = getAdminDb();

    if (mode === "inbox") {
      requireAdminOrInternal(caller);
      const snap = await db
        .collection("supportConversations")
        .orderBy("lastMessageAt", "desc")
        .limit(100)
        .get();
      const conversations = snap.docs.map((d) => {
        const data = d.data() || {};
        return {
          id: d.id,
          ...data,
          lastMessageAt:
            typeof data.lastMessageAt?.toDate === "function"
              ? data.lastMessageAt.toDate().toISOString()
              : data.lastMessageAt || null,
        };
      });
      return jsonWithCors(req, { ok: true, conversations });
    }

    const convId = String(searchParams.get("convId") || "").trim();
    const bookingId = String(searchParams.get("bookingId") || "").trim() || undefined;
    if (!convId) {
      return jsonWithCors(req, { error: "Missing convId" }, { status: 400 });
    }

    const access = await canAccessConversation(db, convId, caller, bookingId);
    if (!access.allowed) {
      return jsonWithCors(req, { error: "Forbidden" }, { status: 403 });
    }

    if (!access.exists) {
      return jsonWithCors(req, { ok: true, messages: [] });
    }

    const msgSnap = await db
      .collection(`supportConversations/${convId}/messages`)
      .orderBy("createdAt", "asc")
      .limit(200)
      .get();

    const messages = msgSnap.docs.map((d) => {
      const data = d.data() || {};
      return {
        id: d.id,
        ...data,
        createdAt:
          typeof data.createdAt?.toDate === "function"
            ? data.createdAt.toDate().toISOString()
            : data.createdAt || null,
      };
    });

    // Clear unread counter for caller
    const isAdmin = caller.role === "admin" || caller.role === "internal";
    await db
      .doc(`supportConversations/${convId}`)
      .set(isAdmin ? { unreadByAdmin: 0 } : { unreadByUser: 0 }, { merge: true })
      .catch(() => {});

    return jsonWithCors(req, { ok: true, messages });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    log.error("Support chat GET failed", {
      errorCode: "SUPPORT_CHAT_GET_FAILED",
      meta: { reason: String((err as Error)?.message || err).slice(0, 200) },
    });
    return jsonWithCors(
      req,
      { ok: false, error: String((err as Error)?.message || "Failed to load chat") },
      { status },
    );
  }
}

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    bucket: "support-chat-send",
    limit: 40,
    windowMs: 60_000,
  });
  if (limited) return limited;

  const log = createRouteLogger("/api/support-chat/messages", req.headers.get("x-request-id"));

  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      action?: "send" | "status";
      convId?: string;
      type?: "text" | "image";
      convType?: "customer_support" | "partner_support" | "booking";
      bookingId?: string;
      userName?: string;
      category?: string;
      text?: string;
      imageUrl?: string;
      status?: "open" | "resolved";
    };

    const convId = String(body.convId || "").trim();
    if (!convId) {
      return jsonWithCors(req, { error: "Missing convId" }, { status: 400 });
    }

    const db = getAdminDb();

    if (body.action === "status") {
      requireAdminOrInternal(caller);
      const nextStatus = body.status === "resolved" ? "resolved" : "open";
      await db.doc(`supportConversations/${convId}`).set(
        { status: nextStatus, updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );
      return jsonWithCors(req, { ok: true, status: nextStatus });
    }

    const access = await canAccessConversation(db, convId, caller, body.bookingId);
    if (!access.allowed) {
      return jsonWithCors(req, { error: "Forbidden" }, { status: 403 });
    }

    const msgType = body.type === "image" ? "image" : "text";
    const textVal = String(body.text || "").trim().slice(0, 4000);
    const imageUrl = body.imageUrl ? String(body.imageUrl).trim() : "";
    if (msgType === "text" && !textVal) {
      return jsonWithCors(req, { error: "Message text is required" }, { status: 400 });
    }
    if (msgType === "image" && !imageUrl) {
      return jsonWithCors(req, { error: "imageUrl is required" }, { status: 400 });
    }

    const isAdmin = caller.role === "admin" || caller.role === "internal";
    const senderRole = isAdmin
      ? "admin"
      : caller.role === "technician"
        ? "technician"
        : "customer";

    const convRef = db.doc(`supportConversations/${convId}`);
    if (!access.exists) {
      await convRef.set(
        {
          type:
            body.convType ||
            (convId.startsWith("booking_")
              ? "booking"
              : convId.startsWith("partner_")
                ? "partner_support"
                : "customer_support"),
          ...(body.bookingId ? { bookingId: body.bookingId } : {}),
          ...(body.category ? { category: body.category } : {}),
          userId: caller.uid,
          userRole: senderRole === "admin" ? "customer" : senderRole,
          userName: String(body.userName || (senderRole === "technician" ? "Partner" : "Customer")),
          participantIds: access.participantIds,
          status: "open",
          lastMessageText: "",
          lastMessageType: msgType,
          lastMessageAt: FieldValue.serverTimestamp(),
          unreadByUser: 0,
          unreadByAdmin: 0,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    }

    const msgRef = await convRef.collection("messages").add({
      senderId: caller.uid,
      senderRole,
      type: msgType,
      text: msgType === "text" ? textVal : "",
      ...(imageUrl ? { imageUrl } : {}),
      readBy: [caller.uid],
      createdAt: FieldValue.serverTimestamp(),
    });

    await convRef.set(
      {
        lastMessageText: msgType === "image" ? "📷 Photo" : textVal.slice(0, 120),
        lastMessageType: msgType,
        lastMessageAt: FieldValue.serverTimestamp(),
        ...(isAdmin
          ? { unreadByUser: FieldValue.increment(1), assignedAdminId: caller.uid }
          : { unreadByAdmin: FieldValue.increment(1), status: "open" }),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

    log.info("Support chat message sent", { uid: caller.uid, meta: { convId, msgType } });
    return jsonWithCors(req, { ok: true, id: msgRef.id }, { status: 201 });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    log.error("Support chat POST failed", {
      errorCode: "SUPPORT_CHAT_POST_FAILED",
      meta: { reason: String((err as Error)?.message || err).slice(0, 200) },
    });
    return jsonWithCors(
      req,
      { ok: false, error: String((err as Error)?.message || "Failed to send message") },
      { status },
    );
  }
}
