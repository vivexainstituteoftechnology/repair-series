"use client";

import { doc, getDoc } from "firebase/firestore";
import { getAuthClient } from "@/lib/firebase/auth";
import { getDb } from "@/lib/firebase/firestore";
import {
  RAZORPAY_UPI_INTENT_CONFIG,
  normalizeRazorpayContact,
} from "@/lib/payments/prefill";

async function resolveCustomerPrefill(
  user: { uid: string; displayName?: string | null; phoneNumber?: string | null; email?: string | null },
  serverCustomer?: { name?: string; contact?: string; email?: string },
): Promise<{ name: string; contact: string; email: string }> {
  let name = String(serverCustomer?.name || user.displayName || "").trim();
  let contact = normalizeRazorpayContact(serverCustomer?.contact || user.phoneNumber || "");
  let email = String(serverCustomer?.email || user.email || "").trim();

  if (!contact || !name || !email) {
    try {
      const db = getDb();
      if (db) {
        const snap = await getDoc(doc(db, "customers", user.uid));
        if (snap.exists()) {
          const data = (snap.data() || {}) as Record<string, unknown>;
          if (!name) name = String(data.name || data.displayName || "").trim();
          if (!contact) {
            contact = normalizeRazorpayContact(
              data.phone || data.phoneNumber || data.mobile || "",
            );
          }
          if (!email) email = String(data.email || "").trim();
        }
      }
    } catch {
      /* non-fatal fallback */
    }
  }
  return { name, contact, email };
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on?: (event: string, cb: (resp: Record<string, unknown>) => void) => void;
    };
  }
}

const SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";
const SCRIPT_TIMEOUT_MS = 12_000;
const API_TIMEOUT_MS = 15_000;

let cachedLogoUrl: string | null | undefined = undefined;

export async function prefetchBrandLogoUrl(): Promise<string | undefined> {
  if (cachedLogoUrl !== undefined) return cachedLogoUrl || undefined;
  try {
    const ctrl = new AbortController();
    const t = window.setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch("/api/settings/public", { signal: ctrl.signal }).finally(() =>
      window.clearTimeout(t),
    );
    if (!res.ok) return undefined;
    const data = (await res.json().catch(() => ({}))) as {
      brandLogoUrl?: string | null;
      logos?: { customer?: { url?: string | null } };
    };
    const url = String(data?.logos?.customer?.url || data?.brandLogoUrl || "").trim();
    cachedLogoUrl = url || null;
    return url || undefined;
  } catch {
    return undefined;
  }
}

const fetchBrandLogoUrl = prefetchBrandLogoUrl;

export function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve(false);
      return;
    }
    if (window.Razorpay) {
      resolve(true);
      return;
    }

    // Remove any previously failed/stalled script tag so retry works cleanly
    const existing = document.querySelector(`script[src="${SCRIPT_URL}"]`);
    if (existing && !window.Razorpay) {
      existing.remove();
    }

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(ok);
    };

    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    const timer = window.setTimeout(() => {
      script.remove();
      finish(false);
    }, SCRIPT_TIMEOUT_MS);

    script.onload = () => finish(Boolean(window.Razorpay));
    script.onerror = () => {
      script.remove();
      finish(false);
    };
    document.body.appendChild(script);
  });
}

async function fetchJsonWithTimeout(url: string, init: RequestInit, timeoutMs = API_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { res, data };
  } finally {
    window.clearTimeout(timer);
  }
}

export type LaunchCheckoutParams = {
  bookingId: string;
  onSuccess?: () => void;
  onError?: (err: Error) => void;
  onDismiss?: () => void;
};

export async function launchRazorpayCustomerCheckout(params: LaunchCheckoutParams): Promise<void> {
  const { bookingId, onSuccess, onError, onDismiss } = params;
  const auth = getAuthClient();
  const user = auth?.currentUser;
  if (!user) {
    throw new Error("Sign in required to proceed with payment.");
  }

  const [loaded, logoUrl] = await Promise.all([loadRazorpayScript(), fetchBrandLogoUrl()]);
  if (!loaded || !window.Razorpay) {
    throw new Error("Could not load Razorpay payment gateway. Check your internet and retry.");
  }

  const token = await user.getIdToken();
  const { res: orderRes, data: orderData } = await fetchJsonWithTimeout(
    "/api/payments/razorpay/create-order",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ bookingId }),
    },
  );

  const orderId = String(orderData.orderId || "");
  const keyId = String(orderData.keyId || "");
  const amountPaise = Math.round(
    Number(orderData.amountPaise) || Number(orderData.amount || 0) * 100,
  );
  if (!orderRes.ok || !orderId || !keyId || amountPaise < 100) {
    throw new Error(String(orderData.error || "Failed to create payment order."));
  }

  const customer = (orderData.customer as { name?: string; contact?: string; email?: string } | undefined) || {};
  const prefill = await resolveCustomerPrefill(user, customer);

  const rzp = new window.Razorpay({
    key: keyId,
    amount: amountPaise,
    currency: "INR",
    name: "Repair Series",
    description: String(orderData.description || `Booking #${bookingId.slice(0, 8)} Payment`),
    ...(logoUrl ? { image: logoUrl } : {}),
    order_id: orderId,
    theme: { color: "#C86A37" },
    ...RAZORPAY_UPI_INTENT_CONFIG,
    prefill: {
      name: prefill.name || "",
      email: prefill.email || "",
      contact: prefill.contact || "",
    },
    handler: async (resp: {
      razorpay_payment_id: string;
      razorpay_order_id: string;
      razorpay_signature: string;
    }) => {
      try {
        const { res: verifyRes, data: verifyData } = await fetchJsonWithTimeout(
          "/api/payments/razorpay/verify",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              bookingId,
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            }),
          },
        );

        if (!verifyRes.ok) {
          throw new Error(String(verifyData.error || "Payment verification failed."));
        }

        onSuccess?.();
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error("Payment verification failed"));
      }
    },
    modal: {
      ondismiss: () => {
        onDismiss?.();
      },
    },
  });

  rzp.on?.("payment.failed", (evt) => {
    const errObj = (evt?.error as { description?: string; reason?: string } | undefined) || {};
    onError?.(
      new Error(errObj.description || errObj.reason || "Payment failed. Please retry."),
    );
  });

  rzp.open();
}

export type VerifiedIntentResult = {
  bookingId: string;
  bookingIds: string[];
  bookingCode: string;
  serviceName: string;
  scheduledDate: string;
  scheduledTime: string;
  totalAmount: number;
};

export type LaunchIntentCheckoutParams = {
  intentId: string;
  orderId: string;
  keyId: string;
  amountPaise: number;
  description: string;
  customer?: { name?: string; contact?: string; email?: string };
  onSuccess: (result: VerifiedIntentResult) => void;
  onError: (err: Error) => void;
  onDismiss: () => void;
};

export function cancelCheckoutIntentBestEffort(
  intentId: string,
  status: "CANCELLED" | "FAILED",
  reason?: string,
): void {
  const auth = getAuthClient();
  const user = auth?.currentUser;
  if (!user || !intentId) return;
  void user
    .getIdToken()
    .then((token) =>
      fetch("/api/checkout/cancel-intent", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ intentId, status, reason }),
      }),
    )
    .catch(() => undefined);
}

export async function launchRazorpayIntentCheckout(
  params: LaunchIntentCheckoutParams,
): Promise<void> {
  const { intentId, orderId, keyId, amountPaise, description, customer, onSuccess, onError, onDismiss } =
    params;
  const auth = getAuthClient();
  const user = auth?.currentUser;
  if (!user) {
    throw new Error("Sign in required to proceed with payment.");
  }

  // Ensure Razorpay is ready (instant no-op if preloaded on checkout mount)
  const [loaded, logoUrl] = await Promise.all([
    window.Razorpay ? Promise.resolve(true) : loadRazorpayScript(),
    fetchBrandLogoUrl(),
  ]);
  if (!loaded || !window.Razorpay) {
    throw new Error("Could not load Razorpay payment gateway. Check your internet and retry.");
  }

  const prefill = await resolveCustomerPrefill(user, customer);

  const rzp = new window.Razorpay({
    key: keyId,
    amount: amountPaise,
    currency: "INR",
    name: "Repair Series",
    description,
    ...(logoUrl ? { image: logoUrl } : {}),
    order_id: orderId,
    theme: { color: "#C86A37" },
    ...RAZORPAY_UPI_INTENT_CONFIG,
    prefill: {
      name: prefill.name || "",
      email: prefill.email || "",
      contact: prefill.contact || "",
    },
    handler: async (resp: {
      razorpay_payment_id: string;
      razorpay_order_id: string;
      razorpay_signature: string;
    }) => {
      try {
        const token = await user.getIdToken();
        const { res: verifyRes, data: verifyData } = await fetchJsonWithTimeout(
          "/api/payments/razorpay/verify",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              intentId,
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            }),
          },
          25_000,
        );
        if (!verifyRes.ok || !verifyData.bookingId) {
          throw new Error(String(verifyData.error || "Payment verification failed."));
        }
        onSuccess({
          bookingId: String(verifyData.bookingId),
          bookingIds: Array.isArray(verifyData.bookingIds)
            ? verifyData.bookingIds.map(String)
            : [String(verifyData.bookingId)],
          bookingCode: String(verifyData.bookingCode || ""),
          serviceName: String(verifyData.serviceName || "Service"),
          scheduledDate: String(verifyData.scheduledDate || ""),
          scheduledTime: String(verifyData.scheduledTime || ""),
          totalAmount: Number(verifyData.totalAmount) || amountPaise / 100,
        });
      } catch (e) {
        onError(e instanceof Error ? e : new Error("Payment verification failed"));
      }
    },
    modal: {
      ondismiss: () => {
        cancelCheckoutIntentBestEffort(intentId, "CANCELLED", "Customer closed Razorpay modal");
        onDismiss();
      },
    },
  });

  rzp.on?.("payment.failed", (evt) => {
    const errObj = (evt?.error as { description?: string; reason?: string } | undefined) || {};
    const msg = errObj.description || errObj.reason || "Payment failed. Please retry.";
    cancelCheckoutIntentBestEffort(intentId, "FAILED", msg);
    onError(new Error(msg));
  });

  rzp.open();
}
