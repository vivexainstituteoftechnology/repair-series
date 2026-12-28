import crypto from "crypto";
import { fetchWithTimeout } from "@/lib/server/fetchWithTimeout";

export function razorpayCredentials() {
  const keyId = String(process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || "").trim();
  const webhookSecret = String(process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
  return { keyId, keySecret, webhookSecret };
}

export function assertRazorpayApiConfigured(): { keyId: string; keySecret: string; auth: string } {
  const { keyId, keySecret } = razorpayCredentials();
  if (!keyId || !keySecret) {
    throw Object.assign(
      new Error("Razorpay is not configured on the server (missing RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET)."),
      { status: 503, code: "RAZORPAY_CONFIG" },
    );
  }
  return {
    keyId,
    keySecret,
    auth: Buffer.from(`${keyId}:${keySecret}`).toString("base64"),
  };
}

export function assertRazorpayWebhookConfigured(): string {
  const { webhookSecret } = razorpayCredentials();
  if (!webhookSecret) {
    throw Object.assign(
      new Error("Razorpay webhook secret is not configured on the server (missing RAZORPAY_WEBHOOK_SECRET)."),
      { status: 503, code: "RAZORPAY_WEBHOOK_CONFIG" },
    );
  }
  return webhookSecret;
}

export async function createRazorpayOrder(params: {
  amountPaise: number;
  receipt: string;
  notes?: Record<string, string>;
}) {
  const { keyId, auth } = assertRazorpayApiConfigured();
  const response = await fetchWithTimeout("https://api.razorpay.com/v1/orders", {
    method: "POST",
    timeoutMs: 12_000,
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: Math.max(100, Math.round(params.amountPaise)),
      currency: "INR",
      receipt: params.receipt.slice(0, 40),
      notes: params.notes || {},
    }),
  });
  const json = (await response.json().catch(() => ({}))) as {
    id?: string;
    error?: { description?: string };
  };
  if (!response.ok || !json.id) {
    throw Object.assign(new Error(json.error?.description || "Could not create Razorpay order"), {
      status: 502,
      code: "RAZORPAY_ORDER_FAILED",
    });
  }
  return { orderId: json.id, keyId };
}

export function verifyRazorpayWebhookSignature(rawBody: string, signature: string): boolean {
  const { webhookSecret } = razorpayCredentials();
  if (!webhookSecret || !signature) return false;
  const expected = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
}

export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  const { keySecret } = razorpayCredentials();
  if (!keySecret || !params.orderId || !params.paymentId || !params.signature) return false;
  const payload = `${params.orderId}|${params.paymentId}`;
  const expected = crypto.createHmac("sha256", keySecret).update(payload).digest("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(params.signature));
  } catch {
    return false;
  }
}

export async function processRazorpayRefund(params: {
  paymentId: string;
  amountPaise?: number;
  notes?: Record<string, string>;
}) {
  const { auth } = assertRazorpayApiConfigured();
  const payload: Record<string, unknown> = {
    notes: params.notes || {},
  };
  if (params.amountPaise && params.amountPaise > 0) {
    payload.amount = Math.round(params.amountPaise);
  }

  const response = await fetchWithTimeout(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.paymentId)}/refund`,
    {
      method: "POST",
      timeoutMs: 15_000,
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );

  const json = (await response.json().catch(() => ({}))) as {
    id?: string;
    status?: string;
    amount?: number;
    error?: { description?: string };
  };

  if (!response.ok || !json.id) {
    throw Object.assign(new Error(json.error?.description || "Could not process Razorpay refund"), {
      status: 502,
      code: "RAZORPAY_REFUND_FAILED",
    });
  }

  return { refundId: json.id, status: json.status, amount: json.amount };
}

export async function createRazorpayPaymentLink(params: {
  amountPaise: number;
  description: string;
  referenceId: string;
  customer?: { name?: string; contact?: string; email?: string };
  notes?: Record<string, string>;
}) {
  const { auth, keyId } = assertRazorpayApiConfigured();
  const payload: Record<string, unknown> = {
    amount: Math.max(100, Math.round(params.amountPaise)),
    currency: "INR",
    accept_partial: false,
    reference_id: params.referenceId.slice(0, 40),
    description: params.description.slice(0, 200),
    notes: params.notes || {},
    reminder_enable: false,
  };
  if (params.customer && (params.customer.name || params.customer.contact || params.customer.email)) {
    payload.customer = {
      ...(params.customer.name ? { name: params.customer.name.slice(0, 50) } : {}),
      ...(params.customer.contact ? { contact: params.customer.contact } : {}),
      ...(params.customer.email ? { email: params.customer.email } : {}),
    };
  }
  const res = await fetchWithTimeout("https://api.razorpay.com/v1/payment_links", {
    method: "POST",
    timeoutMs: 12_000,
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    id?: string;
    short_url?: string;
    status?: string;
    error?: { description?: string };
  };
  if (!res.ok || !json.id) {
    throw Object.assign(
      new Error(json.error?.description || "Could not create Razorpay payment link"),
      { status: 502, code: "RAZORPAY_LINK_FAILED" },
    );
  }
  return {
    paymentLinkId: json.id,
    shortUrl: String(json.short_url || ""),
    status: String(json.status || "created"),
    keyId,
  };
}

export async function createRazorpayQrCode(params: {
  amountPaise: number;
  name: string;
  description: string;
  notes?: Record<string, string>;
}) {
  const { auth } = assertRazorpayApiConfigured();
  const closeBy = Math.floor(Date.now() / 1000) + 30 * 60;
  const res = await fetchWithTimeout("https://api.razorpay.com/v1/payments/qr_codes", {
    method: "POST",
    timeoutMs: 12_000,
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      type: "upi_qr",
      name: params.name.slice(0, 80),
      usage: "single_use",
      fixed_amount: true,
      payment_amount: Math.max(100, Math.round(params.amountPaise)),
      description: params.description.slice(0, 255),
      close_by: closeBy,
      notes: params.notes || {},
    }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    id?: string;
    image_url?: string;
    qr_string?: string;
    status?: string;
    error?: { description?: string };
  };
  if (!res.ok || !json.id) {
    throw Object.assign(
      new Error(json.error?.description || "Razorpay QR generation unavailable on this account"),
      { status: 502, code: "RAZORPAY_QR_FAILED" },
    );
  }
  return {
    qrId: json.id,
    imageUrl: String(json.image_url || ""),
    qrString: String(json.qr_string || ""),
    status: String(json.status || "active"),
  };
}

export async function fetchRazorpayCapturedPayment(params: {
  orderId?: string;
  paymentLinkId?: string;
  qrId?: string;
}): Promise<{ paid: boolean; paymentId?: string; orderId?: string; amountPaise?: number }> {
  const { auth } = assertRazorpayApiConfigured();
  const headers = { Authorization: `Basic ${auth}` };

  if (params.qrId) {
    const res = await fetchWithTimeout(
      `https://api.razorpay.com/v1/payments/qr_codes/${encodeURIComponent(params.qrId)}/payments`,
      { headers, timeoutMs: 10_000 },
    );
    const json = (await res.json().catch(() => ({}))) as {
      items?: Array<{ id?: string; order_id?: string; amount?: number; status?: string }>;
    };
    const captured = (json.items || []).find((p) => String(p.status || "").toLowerCase() === "captured");
    if (captured?.id) {
      return {
        paid: true,
        paymentId: captured.id,
        orderId: captured.order_id,
        amountPaise: Number(captured.amount || 0),
      };
    }
  }

  if (params.paymentLinkId) {
    const res = await fetchWithTimeout(
      `https://api.razorpay.com/v1/payment_links/${encodeURIComponent(params.paymentLinkId)}`,
      { headers, timeoutMs: 10_000 },
    );
    const json = (await res.json().catch(() => ({}))) as {
      status?: string;
      amount?: number;
      payments?: Array<{ payment_id?: string; status?: string; amount?: number }>;
    };
    if (String(json.status || "").toLowerCase() === "paid") {
      const p = (json.payments || []).find(
        (x) => x.payment_id && (!x.status || String(x.status).toLowerCase() === "captured"),
      );
      return {
        paid: true,
        paymentId: p?.payment_id || params.paymentLinkId,
        amountPaise: Number(p?.amount || json.amount || 0),
      };
    }
  }

  if (params.orderId) {
    const res = await fetchWithTimeout(
      `https://api.razorpay.com/v1/orders/${encodeURIComponent(params.orderId)}/payments`,
      { headers, timeoutMs: 10_000 },
    );
    const json = (await res.json().catch(() => ({}))) as {
      items?: Array<{ id?: string; order_id?: string; amount?: number; status?: string }>;
    };
    const captured = (json.items || []).find((p) => String(p.status || "").toLowerCase() === "captured");
    if (captured?.id) {
      return {
        paid: true,
        paymentId: captured.id,
        orderId: captured.order_id || params.orderId,
        amountPaise: Number(captured.amount || 0),
      };
    }
  }

  return { paid: false };
}

export async function fetchRazorpayPaymentById(paymentId: string): Promise<{
  id: string;
  orderId: string;
  status: string;
  amountPaise: number;
  currency: string;
}> {
  const { auth } = assertRazorpayApiConfigured();
  const res = await fetchWithTimeout(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
    {
      headers: { Authorization: `Basic ${auth}` },
      timeoutMs: 12_000,
    },
  );
  const json = (await res.json().catch(() => ({}))) as {
    id?: string;
    order_id?: string;
    status?: string;
    amount?: number;
    currency?: string;
    error?: { description?: string };
  };
  if (!res.ok || !json.id) {
    throw Object.assign(
      new Error(json.error?.description || "Could not verify Razorpay payment"),
      { status: 502, code: "RAZORPAY_PAYMENT_LOOKUP_FAILED" },
    );
  }
  return {
    id: String(json.id),
    orderId: String(json.order_id || ""),
    status: String(json.status || "").toLowerCase(),
    amountPaise: Math.round(Number(json.amount || 0)),
    currency: String(json.currency || "INR").toUpperCase(),
  };
}
