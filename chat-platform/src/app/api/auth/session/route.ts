import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { chatOptions, jsonCors } from "@/lib/cors";
import { getChatAdminAuth, getChatAdminDb, hasChatAdminConfig } from "@/lib/firebase-admin";
import { verifyChatAssertion } from "@/lib/sso";
import { syncBookingConversation } from "@/lib/booking-sync";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return chatOptions(req);
}

export async function POST(req: NextRequest) {
  if (!hasChatAdminConfig()) {
    return jsonCors(
      req,
      { error: "Chat platform Firebase credentials are not configured.", code: "CHAT_NOT_CONFIGURED" },
      503,
    );
  }

  let body: { assertion?: string } = {};
  try {
    body = (await req.json()) as { assertion?: string };
  } catch {
    return jsonCors(req, { error: "Invalid JSON body." }, 400);
  }

  if (!body.assertion) {
    return jsonCors(req, { error: "Missing SSO assertion token." }, 400);
  }

  try {
    const claims = verifyChatAssertion(body.assertion);
    const db = getChatAdminDb();
    const adminAuth = getChatAdminAuth();

    await db.doc(`chatUsers/${claims.uid}`).set(
      {
        uid: claims.uid,
        role: claims.role,
        name: claims.name,
        hasPhone: Boolean(claims.phone),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

    let syncedConversationId: string | null = null;
    if (claims.booking?.bookingId && claims.booking?.customerId) {
      const syncRes = await syncBookingConversation({
        bookingId: claims.booking.bookingId,
        customerId: claims.booking.customerId,
        customerName: claims.booking.customerName,
        customerPhone: claims.booking.customerPhone,
        partnerId: claims.booking.partnerId,
        partnerName: claims.booking.partnerName,
        partnerPhone: claims.booking.partnerPhone,
        serviceName: claims.booking.serviceName,
        bookingStatus: claims.booking.bookingStatus,
      });
      syncedConversationId = syncRes.conversationId;
    }

    const customToken = await adminAuth.createCustomToken(claims.uid, {
      role: claims.role,
    });

    return jsonCors(req, {
      customToken,
      uid: claims.uid,
      role: claims.role,
      name: claims.name,
      syncedConversationId,
    });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonCors(
      req,
      { error: (err as Error)?.message || "Could not create chat session." },
      status,
    );
  }
}
