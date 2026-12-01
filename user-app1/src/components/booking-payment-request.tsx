"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { launchRazorpayCustomerCheckout } from "@/lib/payments/client-checkout";
import { getCustomerTotal } from "@/lib/booking/finance";
import type { BookingDoc } from "@/lib/booking/types";
import { getDb } from "@/lib/firebase/firestore";
import { requireOnlineForBooking } from "@/lib/network/online-check";

type Props = {
  booking: BookingDoc;
  customerId: string;
};

export function BookingPaymentRequestBanner({ booking, customerId }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const pr = booking.paymentRequest as
    | { status?: string; method?: string; amount?: number }
    | undefined;
  const pending =
    pr &&
    String(pr.status).toLowerCase() === "pending" &&
    String(pr.method).toLowerCase() === "rs_app";

  if (!pending || done) return null;

  const amount =
    Number(pr.amount) ||
    getCustomerTotal(booking) ||
    Number(booking.amount) ||
    0;

  const onPay = async () => {
    setError(null);
    try {
      await requireOnlineForBooking();
    } catch (e) {
      setError(e instanceof Error ? e.message : "You're currently offline. Please connect to the internet to confirm your booking.");
      return;
    }
    setLoading(true);
    try {
      await launchRazorpayCustomerCheckout({
        bookingId: String(booking.id),
        onSuccess: () => {
          setDone(true);
          setLoading(false);
        },
        onError: (err) => {
          setError(err.message || "Payment failed");
          setLoading(false);
        },
        onDismiss: () => {
          setLoading(false);
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment failed");
      setLoading(false);
    }
  };

  return (
    <div className="rounded-[24px] border border-orange-200 bg-orange-50 p-6 shadow-sm">
      <h2 className="text-lg font-bold text-[#0a0f1c]">Payment requested</h2>
      <p className="mt-2 text-sm text-[#64748b]">
        Your partner sent a ₹{Math.round(amount)} payment request. Pay securely now
        in the app — same as the mobile booking flow.
      </p>
      {error ? (
        <p className="mt-2 text-sm text-red-600">{error}</p>
      ) : null}
      <Button
        className="mt-4 rounded-full"
        disabled={loading}
        onClick={() => void onPay()}
      >
        {loading ? (
          <>
            <Loader2 className="mr-2 size-4 animate-spin" /> Processing...
          </>
        ) : (
          "Confirm payment"
        )}
      </Button>
    </div>
  );
}
