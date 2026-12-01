import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireApiCaller } from "@/lib/server/auth";
import { apiOptions, jsonWithCors } from "@/lib/server/http";
import {
  getChatIntegrationSecret,
  getChatServiceOrigin,
  signChatSsoAssertion,
  type ChatBridgeRole,
} from "@/lib/server/chat-sync";

export const runtime = "nodejs";

function mapBridgeRole(role: string): ChatBridgeRole {
  if (role === "admin" || role === "internal") return "support";
  if (role === "technician") return "partner";
  return "customer";
}

function readPhone(row: Record<string, unknown> | undefined): string {
  if (!row) return "";
  const hit = [row.phone, row.mobile, row.contactNumber, row.phoneNumber].find(
    (v) => v != null && String(v).trim() !== "",
  );
  return hit ? String(hit).trim() : "";
}

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

async function handleMintToken(req: NextRequest) {
  const caller = await requireApiCaller(req);
  const chatOrigin = getChatServiceOrigin();
  const secret = getChatIntegrationSecret();

  if (!chatOrigin || !secret) {
    return jsonWithCors(
      req,
      {
        configured: false,
        chatOrigin: chatOrigin || null,
        error: "Chat platform URL or integration secret is not configured yet.",
      },
      { status: 503 },
    );
  }

  let bookingId = "";
  if (req.method === "POST") {
    const body = (await req.json().catch(() => ({}))) as { bookingId?: string };
    bookingId = String(body.bookingId || "").trim();
  } else {
    bookingId = String(new URL(req.url).searchParams.get("bookingId") || "").trim();
  }

  const db = await getAdminDb();
  const bridgeRole = mapBridgeRole(caller.role);

  let displayName = bridgeRole === "support" ? "Support Team" : "Repair Series User";
  let phone = "";

  if (bridgeRole === "customer") {
    const custSnap = await db.doc(`customers/${caller.uid}`).get().catch(() => null);
    const data = custSnap?.data() as Record<string, unknown> | undefined;
    if (data?.name) displayName = String(data.name).trim();
    phone = readPhone(data);
  } else if (bridgeRole === "partner") {
    const techSnap = await db.doc(`technicians/${caller.uid}`).get().catch(() => null);
    const data = techSnap?.data() as Record<string, unknown> | undefined;
    if (data?.name) displayName = String(data.name).trim();
    phone = readPhone(data);
  } else {
    const admSnap = await db.doc(`adminUsers/${caller.uid}`).get().catch(() => null);
    const data = admSnap?.data() as Record<string, unknown> | undefined;
    if (data?.name) displayName = String(data.name).trim();
  }

  let bookingHint:
    | {
        bookingId: string;
        serviceName?: string;
        bookingStatus?: string;
        customerId: string;
        customerName?: string;
        customerPhone?: string;
        partnerId?: string | null;
        partnerName?: string;
        partnerPhone?: string;
      }
    | undefined;

  if (bookingId) {
    const bSnap = await db.doc(`bookings/${bookingId}`).get();
    if (!bSnap.exists) {
      return jsonWithCors(req, { error: "Booking not found." }, { status: 404 });
    }
    const b = (bSnap.data() || {}) as Record<string, unknown>;
    const customerId = String(b.customerId || "").trim();
    const partnerId = b.technicianId ? String(b.technicianId).trim() : null;

    const isAllowed =
      bridgeRole === "support" ||
      caller.uid === customerId ||
      (Boolean(partnerId) && caller.uid === partnerId);

    if (!isAllowed) {
      return jsonWithCors(
        req,
        { error: "You are not currently assigned to this booking chat." },
        { status: 403 },
      );
    }

    let customerPhone = String(b.customerPhone || "").trim();
    let partnerPhone = String(b.technicianPhone || "").trim();
    if (!customerPhone && customerId) {
      const cSnap = await db.doc(`customers/${customerId}`).get().catch(() => null);
      customerPhone = readPhone(cSnap?.data() as Record<string, unknown> | undefined);
    }
    if (!partnerPhone && partnerId) {
      const pSnap = await db.doc(`technicians/${partnerId}`).get().catch(() => null);
      partnerPhone = readPhone(pSnap?.data() as Record<string, unknown> | undefined);
    }

    bookingHint = {
      bookingId,
      serviceName: String(b.serviceName || "Repair Service").trim(),
      bookingStatus: String(b.status || "Assigned").trim(),
      customerId,
      customerName: String(b.customerName || "Customer").trim(),
      ...(customerPhone ? { customerPhone } : {}),
      partnerId,
      partnerName: partnerId ? String(b.technicianName || "Partner").trim() : "",
      ...(partnerId && partnerPhone ? { partnerPhone } : {}),
    };
  }

  const now = Math.floor(Date.now() / 1000);
  const assertion = signChatSsoAssertion({
    uid: caller.uid,
    role: bridgeRole,
    name: displayName,
    ...(phone ? { phone } : {}),
    iat: now,
    exp: now + 300,
    ...(bookingHint ? { booking: bookingHint } : {}),
  });

  return jsonWithCors(req, {
    configured: true,
    chatOrigin,
    assertion,
    role: bridgeRole,
    expiresInSec: 300,
  });
}

export async function POST(req: NextRequest) {
  try {
    return await handleMintToken(req);
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: (err as Error)?.message || "Could not authenticate chat bridge." },
      { status },
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    return await handleMintToken(req);
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: (err as Error)?.message || "Could not authenticate chat bridge." },
      { status },
    );
  }
}
