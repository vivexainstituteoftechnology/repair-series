/**
 * Shared Razorpay Checkout prefill normalizer and UPI Intent configuration.
 */

/**
 * Normalizes any Indian phone number into Razorpay-compatible `+91XXXXXXXXXX` format.
 * Accepts "9876543210", "09876543210", "919876543210", "+91 98765-43210", etc.
 */
export function normalizeRazorpayContact(raw?: unknown): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("0") && /^[6-9]\d{9}$/.test(digits.slice(1))) {
    return `+91${digits.slice(1)}`;
  }
  if (digits.length === 12 && digits.startsWith("91") && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  if (digits.length > 10 && /^[6-9]\d{9}$/.test(digits.slice(-10))) {
    return `+91${digits.slice(-10)}`;
  }
  return "";
}

/**
 * Prioritizes "Pay using UPI App" (intent -> collect -> qr) inside Razorpay Checkout
 * while keeping Cards, NetBanking, and Wallets available below.
 */
export const RAZORPAY_UPI_INTENT_CONFIG = {
  method: {
    upi: true,
    card: true,
    netbanking: true,
    wallet: true,
  },
  config: {
    display: {
      blocks: {
        upi: {
          name: "Pay using UPI App",
          instruments: [{ method: "upi", flows: ["intent", "collect", "qr"] }],
        },
      },
      sequence: ["block.upi"],
      preferences: {
        show_default_blocks: true,
      },
    },
  },
} as const;
