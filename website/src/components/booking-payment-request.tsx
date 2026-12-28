"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { launchRazorpayCustomerCheckout } from "@/lib/payments/client-checkout";
import { getCustomerTotal } from "@/lib/booking/finance";
import type { BookingDoc } from "@/lib/booking/types";
import { requireOnlineForBooking } from "@/lib/network/online-check";

type Props = {
  booking: BookingDoc;
  customerId: string;
};

export function BookingPaymentRequestBanner({ booking }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dismissedOnce, setDismissedOnce] = useState(false);
  const [done, setDone] = useState(false);

  const pr = booking.paymentRequest as
    | { status?: string; method?: string; amount?: number }
    | undefined;
  const payment = (booking as { payment?: { status?: string; amount?: number } }).payment;
  const payStatusUpper = String(payment?.status ?? booking.paymentStatus ?? "").toUpperCase();
  const isPaid = payStatusUpper === "PAID" || payStatusUpper === "CASH_COLLECTED" || payStatusUpper === "REFUNDED";
  const isCancelled = ["cancelled", "canceled"].includes(String(booking.status || "").toLowerCase());

  const pendingRequest =
    Boolean(pr) &&
    String(pr?.status).toLowerCase() === "pending" &&
    String(pr?.method).toLowerCase() === "rs_app";
  const pendingVisitOnlyOnline =
    payStatusUpper === "PAYMENT_PENDING" &&
    Boolean((booking as { paymentRequired?: boolean }).paymentRequired);

  if (done || isPaid || isCancelled || (!pendingRequest && !pendingVisitOnlyOnline)) {
    return null;
  }

  const amount =
    Number(pr?.amount) ||
    Number(payment?.amount) ||
    getCustomerTotal(booking) ||
    Number(booking.amount) ||
    0;

  const onPay = async () => {
    setError(null);
    try {
      await requireOnlineForBooking();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "You're currently offline. Please connect to the internet to complete payment.",
      );
      return;
    }
    setLoading(true);
    try {
      await launchRazorpayCustomerCheckout({
        bookingId: String(booking.id),
        onSuccess: () => {
          setDone(true);
          setDismissedOnce(false);
          setLoading(false);
        },
        onError: (err) => {
          setError(err.message || "Payment failed. Please retry.");
          setDismissedOnce(true);
          setLoading(false);
        },
        onDismiss: () => {
          setDismissedOnce(true);
          setLoading(false);
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment failed. Please retry.");
      setDismissedOnce(true);
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-orange-200 bg-orange-50 p-5">
      <h2 className="text-base font-bold text-[#0a0f1c]">
        {pendingVisitOnlyOnline ? "Visit fee payment pending" : "Payment requested"}
      </h2>
      <p className="mt-1.5 text-sm text-[#64748b]">
        {pendingVisitOnlyOnline
          ? `Please pay the ₹${Math.round(amount)} visit fee securely via UPI, card, or NetBanking.`
          : `Your partner sent a ₹${Math.round(amount)} payment request. Pay securely now via UPI, card, or NetBanking.`}
      </p>
      {error ? (
        <p className="mt-2 text-sm font-medium text-red-600">{error}</p>
      ) : null}
      <Button
        className="mt-4 rounded-lg bg-[#C86A37] text-white hover:bg-[#9A4206]"
        disabled={loading}
        onClick={() => void onPay()}
      >
        {loading ? (
          <>
            <Loader2 className="mr-2 size-4 animate-spin" /> Processing...
          </>
        ) : error || dismissedOnce ? (
          `Retry Payment · ₹${Math.round(amount)}`
        ) : (
          `Pay Now · ₹${Math.round(amount)}`
        )}
      </Button>
    </div>
  );
}
