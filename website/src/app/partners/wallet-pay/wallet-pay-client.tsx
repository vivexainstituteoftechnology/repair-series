"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { loadRazorpayScript } from "@/lib/payments/client-checkout";
import {
  RAZORPAY_UPI_INTENT_CONFIG,
  normalizeRazorpayContact,
} from "@/lib/payments/prefill";

function WalletPayContent() {
  const params = useSearchParams();
  const token = String(params.get("token") || "").trim();
  const [message, setMessage] = useState(
    token ? "Loading secure checkout…" : "Invalid checkout link.",
  );
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const autoOpenedTokenRef = useRef<string | null>(null);

  const openCheckout = useCallback(async () => {
    if (!token) return;
    setError(null);
    setBusy(true);
    setMessage("Loading secure checkout…");
    try {
      const [res, loaded, settingsRes] = await Promise.all([
        fetch(`/api/partners/wallet/pay/checkout?token=${encodeURIComponent(token)}`),
        loadRazorpayScript(),
        fetch("/api/settings/public").catch(() => null),
      ]);
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        alreadyPaid?: boolean;
        orderId?: string;
        amountPaise?: number;
        keyId?: string;
        paymentIntentId?: string;
        partner?: { name?: string; contact?: string; email?: string };
      };
      if (!res.ok) {
        setError(json.error || "Checkout unavailable");
        setMessage("");
        setBusy(false);
        return;
      }
      if (json.alreadyPaid) {
        setDone(true);
        setMessage("Payment already recorded. You can close this window and refresh your Partner wallet.");
        setBusy(false);
        return;
      }
      if (!loaded || !window.Razorpay || !json.keyId || !json.orderId) {
        setError("Could not load Razorpay checkout. Please check your connection and retry.");
        setMessage("");
        setBusy(false);
        return;
      }

      let logoUrl: string | undefined;
      if (settingsRes?.ok) {
        const s = (await settingsRes.json().catch(() => ({}))) as {
          brandLogoUrl?: string | null;
          logos?: { partner?: { url?: string | null }; customer?: { url?: string | null } };
        };
        logoUrl =
          String(s?.logos?.partner?.url || s?.logos?.customer?.url || s?.brandLogoUrl || "").trim() ||
          undefined;
      }

      const amountPaise = Math.round(Number(json.amountPaise) || 0);
      const prefillName = String(json.partner?.name || "").trim();
      const prefillEmail = String(json.partner?.email || "").trim();
      const prefillContact = normalizeRazorpayContact(json.partner?.contact || "");
      const rzp = new window.Razorpay({
        key: json.keyId,
        amount: amountPaise,
        currency: "INR",
        name: "Repair Series",
        description: "Partner wallet settlement payment",
        ...(logoUrl ? { image: logoUrl } : {}),
        order_id: json.orderId,
        theme: { color: "#C86A37" },
        ...RAZORPAY_UPI_INTENT_CONFIG,
        prefill: {
          name: prefillName,
          email: prefillEmail,
          contact: prefillContact,
        },
        handler: async (resp: {
          razorpay_payment_id: string;
          razorpay_order_id: string;
          razorpay_signature: string;
        }) => {
          setMessage("Verifying payment…");
          try {
            const verifyRes = await fetch("/api/partners/wallet/pay/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                paymentIntentId: json.paymentIntentId,
                checkoutToken: token,
                razorpayOrderId: resp.razorpay_order_id,
                razorpayPaymentId: resp.razorpay_payment_id,
                razorpaySignature: resp.razorpay_signature,
              }),
            });
            const verifyJson = (await verifyRes.json().catch(() => ({}))) as { error?: string };
            if (!verifyRes.ok) {
              setError(
                verifyJson.error ||
                  "Payment captured — verification pending. Return to the Partner App to refresh.",
              );
              setBusy(false);
              return;
            }
            setDone(true);
            setError(null);
            setMessage("Payment verified and wallet credited! You can return to the Partner App.");
            setBusy(false);
          } catch {
            setError("Could not confirm verification. Please return to the Partner App and refresh.");
            setBusy(false);
          }
        },
        modal: {
          ondismiss: () => {
            setBusy(false);
            setMessage("Payment cancelled. Tap below to retry.");
          },
        },
      });
      rzp.on?.("payment.failed", (evt) => {
        const errObj = (evt?.error as { description?: string } | undefined) || {};
        setError(errObj.description || "Payment failed. Please retry.");
        setBusy(false);
      });
      rzp.open();
      setMessage("Complete payment in the Razorpay window.");
    } catch {
      setError("Network error. Please retry or return to the Partner App.");
      setMessage("");
      setBusy(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token || autoOpenedTokenRef.current === token) return;
    const timer = window.setTimeout(() => {
      autoOpenedTokenRef.current = token;
      void openCheckout();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [token, openCheckout]);

  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="mb-3 text-xl font-bold text-[#0A0F1C]">Repair Series settlement</h1>
      {message ? (
        <p className={`text-sm ${done ? "font-semibold text-emerald-700" : "text-[#64748B]"}`}>
          {message}
        </p>
      ) : null}
      {error ? <p className="mt-2 text-sm font-medium text-red-600">{error}</p> : null}
      {!done && token && !busy ? (
        <button
          type="button"
          onClick={() => void openCheckout()}
          className="mt-5 rounded-lg bg-[#C86A37] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#9A4206]"
        >
          Retry Payment
        </button>
      ) : null}
    </main>
  );
}

export default function PartnerWalletPayClient() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center px-6 text-center">
          <h1 className="mb-3 text-xl font-bold text-[#0A0F1C]">Repair Series settlement</h1>
          <p className="text-sm text-[#64748B]">Loading secure checkout…</p>
        </main>
      }
    >
      <WalletPayContent />
    </Suspense>
  );
}
