import { apiRequest } from "./apiClient";

export type PartnerChatSession = {
  configured: boolean;
  chatOrigin: string;
  assertion: string;
  role: string;
};

export const PARTNER_CHAT_SUPPORT_CATEGORIES = [
  { id: "job_issue", label: "Job Issue", hint: "Scope, OTP or extra parts help" },
  { id: "payout_wallet", label: "Payout & Wallet", hint: "Settlement & balance query" },
  { id: "customer_unavailable", label: "Customer Unavailable", hint: "Doorstep reachability support" },
  { id: "app_technical_help", label: "App Technical Help", hint: "GPS, upload or notification help" },
  { id: "other_partner_support", label: "Other Partner Support", hint: "General partner operations" },
] as const;

export async function requestPartnerChatSession(
  bookingId?: string,
): Promise<PartnerChatSession> {
  return apiRequest<PartnerChatSession>("/api/chat/token", {
    method: "POST",
    data: bookingId ? { bookingId } : {},
  });
}

export async function exchangePartnerChatToken(
  chatOrigin: string,
  assertion: string,
): Promise<{ customToken: string; uid: string; syncedConversationId?: string }> {
  const res = await fetch(`${chatOrigin.replace(/\/$/, "")}/api/auth/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ assertion }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.customToken) {
    throw new Error(data.error || "Could not connect to Chat service.");
  }
  return data;
}
