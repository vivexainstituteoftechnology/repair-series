import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { hasAdminRole, requireApiCaller, type ApiCaller } from "@/lib/server/auth";
import { apiOptions, jsonWithCors } from "@/lib/server/http";
import { createRouteLogger } from "@/lib/server/logger";
import { enforceRateLimit } from "@/lib/server/rateLimit";

export const runtime = "nodejs";

const SUPPORT_ADMIN_ROLES = [
  "superAdmin",
  "bookingManager",
  "technicianManager",
  "supportManager",
];

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

function isAllowedChatImageUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" && parsed.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}

async function canAccessConversation(
  db: ReturnType<typeof getAdminDb>,
  convId: string,
  caller: ApiCaller,
  bookingId?: string,
): Promise<{
  allowed: boolean;
  exists: boolean;
  participantIds: string[];
  ownerUserId?: string;
  technicianId?: string;
  isBookingConv: boolean;
}> {
  const isAdmin = hasAdminRole(caller, SUPPORT_ADMIN_ROLES);
  const snap = await db.doc(`supportConversations/${convId}`).get();
  if (snap.exists) {
    const data = (snap.data() || {}) as Record<string, unknown>;
    const participants = Array.isArray(data.participantIds)
      ? data.participantIds.map((p) => String(p))
      : [];
    const isBookingConv = String(data.type || "") === "booking" || convId.startsWith("booking_");
    return {
      allowed: isAdmin || participants.includes(caller.uid),
      exists: true,
      participantIds: participants,
      ownerUserId: String(data.userId || ""),
      technicianId: String(data.technicianId || ""),
      isBookingConv,
    };
  }

  // Only allow exact deterministic support conversation IDs for the caller's own UID
  if (
    convId === `customer_support_${caller.uid}` ||
    convId === `partner_support_${caller.uid}`
  ) {
    return {
      allowed: true,
      exists: false,
      participantIds: [caller.uid],
      ownerUserId: caller.uid,
      isBookingConv: false,
    };
  }

  if (convId.startsWith("booking_")) {
    const derivedBookingId = convId.slice("booking_".length).trim();
    if (!derivedBookingId || (bookingId && bookingId !== derivedBookingId)) {
      return { allowed: false, exists: false, participantIds: [], isBookingConv: true };
    }
    const bSnap = await db.doc(`bookings/${derivedBookingId}`).get();
    if (bSnap.exists) {
      const b = (bSnap.data() || {}) as Record<string, unknown>;
      const customerId = b.customerId ? String(b.customerId) : "";
      const technicianId = b.technicianId ? String(b.technicianId) : "";
      const participants = [customerId, technicianId].filter(Boolean);
      return {
        allowed: isAdmin || participants.includes(caller.uid),
        exists: false,
        participantIds: Array.from(new Set(participants)),
        ownerUserId: customerId,
        technicianId,
        isBookingConv: true,
      };
    }
  }

  return { allowed: false, exists: false, participantIds: [], isBookingConv: false };
}

export async function GET(req: NextRequest) {
  const log = createRouteLogger("/api/support-chat/messages", req.headers.get("x-request-id"));
  try {
    const caller = await requireApiCaller(req);
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get("mode") || "messages";
    const db = getAdminDb();

    const isAdmin = hasAdminRole(caller, SUPPORT_ADMIN_ROLES);

    if (mode === "inbox") {
      if (!isAdmin) {
        return jsonWithCors(req, { error: "Forbidden" }, { status: 403 });
      }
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

    // Clear unread counter strictly for the caller's side (never let partner clear customer's unreadByUser)
    const unreadPatch = isAdmin
      ? { unreadByAdmin: 0 }
      : access.isBookingConv && caller.uid !== access.ownerUserId
        ? { unreadByPartner: 0 }
        : { unreadByUser: 0 };

    await db
      .doc(`supportConversations/${convId}`)
      .set(unreadPatch, { merge: true })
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
    const isAdmin = hasAdminRole(caller, SUPPORT_ADMIN_ROLES);

    if (body.action === "status") {
      if (!isAdmin) {
        return jsonWithCors(req, { error: "Forbidden" }, { status: 403 });
      }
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
    if (imageUrl && !isAllowedChatImageUrl(imageUrl)) {
      return jsonWithCors(
        req,
        { error: "Invalid image URL. Only verified HTTPS Cloudinary uploads are allowed." },
        { status: 400 },
      );
    }

    const senderRole = isAdmin
      ? "admin"
      : caller.role === "technician" || (access.isBookingConv && caller.uid === access.technicianId)
        ? "technician"
        : "customer";

    const convRef = db.doc(`supportConversations/${convId}`);
    if (!access.exists) {
      await convRef.set(
        {
          type:
            convId.startsWith("booking_")
              ? "booking"
              : convId.startsWith("partner_support_")
                ? "partner_support"
                : "customer_support",
          ...(convId.startsWith("booking_") ? { bookingId: convId.slice("booking_".length) } : {}),
          ...(body.category ? { category: String(body.category).slice(0, 80) } : {}),
          userId: access.ownerUserId || caller.uid,
          ...(access.technicianId ? { technicianId: access.technicianId } : {}),
          userRole: senderRole === "admin" ? "customer" : senderRole,
          userName: String(body.userName || (senderRole === "technician" ? "Partner" : "Customer")).slice(0, 100),
          participantIds: access.participantIds,
          status: "open",
          lastMessageText: "",
          lastMessageType: msgType,
          lastMessageAt: FieldValue.serverTimestamp(),
          unreadByUser: 0,
          unreadByPartner: 0,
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

    const unreadBump = isAdmin
      ? {
          unreadByUser: FieldValue.increment(1),
          ...(access.isBookingConv ? { unreadByPartner: FieldValue.increment(1) } : {}),
          assignedAdminId: caller.uid,
        }
      : access.isBookingConv
        ? caller.uid === access.ownerUserId
          ? { unreadByPartner: FieldValue.increment(1), unreadByAdmin: FieldValue.increment(1), status: "open" }
          : { unreadByUser: FieldValue.increment(1), unreadByAdmin: FieldValue.increment(1), status: "open" }
        : { unreadByAdmin: FieldValue.increment(1), status: "open" };

    await convRef.set(
      {
        lastMessageText: msgType === "image" ? "📷 Photo" : textVal.slice(0, 120),
        lastMessageType: msgType,
        lastMessageAt: FieldValue.serverTimestamp(),
        ...unreadBump,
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
