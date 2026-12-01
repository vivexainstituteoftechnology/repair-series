import crypto from "node:crypto";
import type { ChatRole } from "./types";

export type ChatSsoBookingHint = {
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

export type ChatSsoPayload = {
  uid: string;
  role: ChatRole;
  name: string;
  phone?: string;
  iat: number;
  exp: number;
  booking?: ChatSsoBookingHint;
};

function getSharedSecret(): string {
  const secret = (process.env.CHAT_INTEGRATION_SECRET || "").trim();
  if (!secret) {
    throw Object.assign(
      new Error("CHAT_INTEGRATION_SECRET is not configured."),
      { status: 503, code: "CHAT_SECRET_MISSING" },
    );
  }
  return secret;
}

export function signChatAssertion(payload: ChatSsoPayload): string {
  const secret = getSharedSecret();
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyChatAssertion(token: string): ChatSsoPayload {
  const secret = getSharedSecret();
  const parts = String(token || "").split(".");
  if (parts.length !== 2) {
    throw Object.assign(new Error("Invalid chat assertion format."), { status: 401 });
  }
  const [encoded, sig] = parts;
  const expected = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw Object.assign(new Error("Invalid chat assertion signature."), { status: 401 });
  }

  let parsed: ChatSsoPayload;
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as ChatSsoPayload;
  } catch {
    throw Object.assign(new Error("Malformed chat assertion payload."), { status: 400 });
  }

  const now = Math.floor(Date.now() / 1000);
  if (!parsed?.uid || !parsed?.exp || parsed.exp < now - 30) {
    throw Object.assign(new Error("Chat session assertion expired. Please refresh."), { status: 401 });
  }

  return parsed;
}
