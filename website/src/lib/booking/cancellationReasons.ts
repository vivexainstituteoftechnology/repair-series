export const PARTNER_CANCEL_REASONS = [
  "Personal emergency",
  "Vehicle/transport issue",
  "Health issue",
  "Unable to reach customer location",
  "Incorrect service assignment",
  "Other",
] as const;

export type PartnerCancelReason = (typeof PARTNER_CANCEL_REASONS)[number];

export function isIrreversiblePaymentState(booking: Record<string, unknown>): boolean {
  const paymentObj = (booking.payment as Record<string, unknown> | undefined) || {};
  const payStatus = String(paymentObj.status ?? booking.paymentStatus ?? "").toUpperCase();
  return (
    payStatus === "PAID" ||
    payStatus === "CASH_COLLECTED" ||
    payStatus === "SETTLED" ||
    payStatus === "REFUNDED"
  );
}

export function isPartnerCancellableBooking(booking: Record<string, unknown>): {
  ok: boolean;
  reason?: string;
  code?: string;
} {
  const status = String(booking.status || "").toLowerCase().replace(/\s+/g, "");
  const lifecycle = String(booking.lifecycleStatus || "").toUpperCase();

  if (status === "completed" || lifecycle === "COMPLETED") {
    return {
      ok: false,
      code: "ALREADY_COMPLETED",
      reason: "Completed bookings cannot be cancelled by a partner. Contact Admin.",
    };
  }
  if (status === "visitonly" || lifecycle === "VISIT_ONLY") {
    return {
      ok: false,
      code: "ALREADY_VISIT_ONLY",
      reason: "Visit-only closed bookings cannot be cancelled. Contact Admin.",
    };
  }
  if (status === "cancelled" || status === "canceled" || lifecycle === "CANCELLED") {
    return {
      ok: false,
      code: "ALREADY_CANCELLED",
      reason: "This booking has already been cancelled.",
    };
  }
  if (isIrreversiblePaymentState(booking)) {
    return {
      ok: false,
      code: "PAYMENT_FINALIZED",
      reason: "Payment is already finalized for this booking. Contact Admin for cancellation.",
    };
  }
  return { ok: true };
}
