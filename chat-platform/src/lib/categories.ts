export type SupportCategoryDef = {
  id: string;
  label: string;
  description: string;
  slaHint: string;
};

export const CUSTOMER_SUPPORT_CATEGORIES: SupportCategoryDef[] = [
  {
    id: "booking_help",
    label: "Booking Help",
    description: "Slot timing, service details, or booking confirmation status.",
    slaHint: "Typically replies in under 5 mins",
  },
  {
    id: "payment_refund",
    label: "Payment & Refund",
    description: "Online payment status, extra charges, invoices, or refunds.",
    slaHint: "Finance & billing support",
  },
  {
    id: "technician_issue",
    label: "Technician Issue",
    description: "Arrival delay, service quality concern, or technician feedback.",
    slaHint: "Priority escalation",
  },
  {
    id: "reschedule_cancel",
    label: "Reschedule / Cancellation",
    description: "Modify arrival slot or check 2-hour free cancellation policy.",
    slaHint: "Quick slot adjustment",
  },
  {
    id: "other_support",
    label: "Other Support",
    description: "General questions, 30-day warranty requests, or feedback.",
    slaHint: "Customer care desk",
  },
];

export const PARTNER_SUPPORT_CATEGORIES: SupportCategoryDef[] = [
  {
    id: "job_issue",
    label: "Job Issue",
    description: "Scope changes, extra parts approval, or job OTP assistance.",
    slaHint: "Partner operations desk",
  },
  {
    id: "payout_wallet",
    label: "Payout & Wallet",
    description: "Settlement balance, commission deductions, or withdrawal status.",
    slaHint: "Partner finance desk",
  },
  {
    id: "customer_unavailable",
    label: "Customer Unavailable",
    description: "Customer unreachable at gate/phone or premises locked.",
    slaHint: "Immediate dispatch assistance",
  },
  {
    id: "app_technical_help",
    label: "App Technical Help",
    description: "Partner app GPS, check-in, upload, or notification issues.",
    slaHint: "Technical helpdesk",
  },
  {
    id: "other_partner_support",
    label: "Other Partner Support",
    description: "Account verification, zone updates, or general queries.",
    slaHint: "Partner care team",
  },
];

export function findSupportCategory(
  type: "customer_support" | "partner_support",
  categoryId?: string,
): SupportCategoryDef {
  const list =
    type === "partner_support"
      ? PARTNER_SUPPORT_CATEGORIES
      : CUSTOMER_SUPPORT_CATEGORIES;
  return (
    list.find((c) => c.id === categoryId) ?? list[list.length - 1]
  );
}
