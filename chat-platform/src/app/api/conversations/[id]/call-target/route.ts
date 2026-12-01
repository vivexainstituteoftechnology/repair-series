import { NextRequest } from "next/server";
import { chatOptions, jsonCors } from "@/lib/cors";
import { getChatAdminDb, hasChatAdminConfig } from "@/lib/firebase-admin";
import { assertActiveConversationAccess, requireChatCaller } from "@/lib/auth";
import type { ConversationDoc } from "@/lib/types";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

function toTelUri(raw?: string | null): string | null {
  const digits = String(raw || "").replace(/[^\d+]/g, "");
  if (!digits || digits.replace(/\D/g, "").length < 10) return null;
  if (digits.startsWith("+")) return `tel:${digits}`;
  const last10 = digits.slice(-10);
  return `tel:+91${last10}`;
}

export function OPTIONS(req: NextRequest) {
  return chatOptions(req);
}

export async function GET(req: NextRequest, { params }: Params) {
  if (!hasChatAdminConfig()) {
    return jsonCors(req, { error: "Chat platform not configured." }, 503);
  }

  try {
    const { id } = await params;
    const caller = await requireChatCaller(req);
    const db = getChatAdminDb();

    const convSnap = await db.doc(`conversations/${id}`).get();
    if (!convSnap.exists) {
      return jsonCors(req, { error: "Conversation not found." }, 404);
    }
    const conv = { id: convSnap.id, ...(convSnap.data() as Omit<ConversationDoc, "id">) };
    assertActiveConversationAccess(caller, conv);

    if (conv.type !== "booking") {
      return jsonCors(req, { error: "Direct call is available for active booking chats." }, 400);
    }

    const bookingStatus = String(conv.bookingStatus || "").toLowerCase();
    if (bookingStatus === "cancelled" || conv.status === "closed") {
      return jsonCors(req, { error: "Call unavailable for cancelled or closed bookings." }, 403);
    }

    const contactSnap = await db.doc(`privateContacts/${id}`).get();
    if (!contactSnap.exists) {
      return jsonCors(req, { error: "Phone number not available for this booking yet." }, 404);
    }
    const contacts = contactSnap.data() as {
      customerId?: string;
      customerName?: string;
      customerPhone?: string | null;
      partnerId?: string | null;
      partnerName?: string | null;
      partnerPhone?: string | null;
    };

    if (caller.uid === conv.customerId) {
      if (!conv.partnerId) {
        return jsonCors(req, { error: "No partner currently assigned to this booking." }, 404);
      }
      const dialUri = toTelUri(contacts.partnerPhone);
      if (!dialUri) {
        return jsonCors(req, { error: "Partner phone number not available." }, 404);
      }
      return jsonCors(req, {
        dialUri,
        displayName: contacts.partnerName || conv.partnerName || "Partner",
        counterpartyRole: "partner",
      });
    }

    if (caller.uid === conv.partnerId) {
      const dialUri = toTelUri(contacts.customerPhone);
      if (!dialUri) {
        return jsonCors(req, { error: "Customer phone number not available." }, 404);
      }
      return jsonCors(req, {
        dialUri,
        displayName: contacts.customerName || conv.customerName || "Customer",
        counterpartyRole: "customer",
      });
    }

    return jsonCors(req, { error: "Not authorized to place a call on this conversation." }, 403);
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonCors(req, { error: (err as Error)?.message || "Could not look up call target." }, status);
  }
}
