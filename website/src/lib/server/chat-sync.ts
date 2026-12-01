import crypto from "node:crypto";

export type ChatBridgeRole = "customer" | "partner" | "support" | "admin";

export type ChatAssertionPayload = {
  uid: string;
  role: ChatBridgeRole;
  name: string;
  phone?: string;
  iat: number;
  exp: number;
  booking?: {
    bookingId: string;
    serviceName?: string;
    bookingStatus?: string;
    customerId: string;
    customerName?: string;
    customerPhone?: string;
    partnerId?: string | null;
    partnerName?: string;
    partnerPhone?: string;
  };
};

export function getChatServiceOrigin(): string {
  return (
    process.env.CHAT_API_URL ||
    process.env.NEXT_PUBLIC_CHAT_API_URL ||
    ""
  )
    .trim()
    .replace(/\/$/, "");
}

export function getChatIntegrationSecret(): string {
  return (process.env.CHAT_INTEGRATION_SECRET || "").trim();
}

export function isChatBridgeConfigured(): boolean {
  return Boolean(getChatServiceOrigin() && getChatIntegrationSecret());
}

export function signChatSsoAssertion(payload: ChatAssertionPayload): string {
  const secret = getChatIntegrationSecret();
  if (!secret) {
    throw new Error("CHAT_INTEGRATION_SECRET is not configured.");
  }
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export async function syncChatBookingAssignment(params: {
  bookingId: string;
  customerId: string;
  customerName?: string;
  customerPhone?: string;
  partnerId?: string | null;
  partnerName?: string;
  partnerPhone?: string;
  serviceName?: string;
  bookingStatus?: string;
}): Promise<{ synced: boolean }> {
  const origin = getChatServiceOrigin();
  const secret = getChatIntegrationSecret();
  if (!origin || !secret || !params.bookingId || !params.customerId) {
    return { synced: false };
  }

  try {
    const now = Math.floor(Date.now() / 1000);
    const sigToken = signChatSsoAssertion({
      uid: "system_booking_sync",
      role: "support",
      name: "Repair Series Assignment Engine",
      iat: now,
      exp: now + 120,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(`${origin}/api/conversations/sync-booking`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Chat-Signature": sigToken,
      },
      body: JSON.stringify(params),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return { synced: res.ok };
  } catch {
    return { synced: false };
  }
}
