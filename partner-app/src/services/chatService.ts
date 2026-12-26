export const PARTNER_CHAT_SUPPORT_CATEGORIES = [
  { id: "job_issue", label: "Job Issue", hint: "Scope, OTP or extra parts help" },
  { id: "payout_wallet", label: "Payout & Wallet", hint: "Settlement & balance query" },
  { id: "customer_unavailable", label: "Customer Unavailable", hint: "Doorstep reachability support" },
  { id: "app_technical_help", label: "App Technical Help", hint: "GPS, upload or notification help" },
  { id: "other_partner_support", label: "Other Partner Support", hint: "General partner operations" },
] as const;

export type SupportChatMessage = {
  id: string;
  senderId: string;
  senderRole: "customer" | "technician" | "admin";
  type: "text" | "image";
  text?: string;
  imageUrl?: string;
  createdAt?: any;
};

export function resolveSupportConversationId(opts: {
  mode: "booking" | "partner_support";
  bookingId?: string;
  partnerUid: string;
}): string {
  if (opts.mode === "booking" && opts.bookingId) {
    return `booking_${opts.bookingId}`;
  }
  return `partner_support_${opts.partnerUid}`;
}
