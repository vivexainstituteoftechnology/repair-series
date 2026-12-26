# Integration — Razorpay

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · Server-side credentials only (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`).

## 1. Implemented Payment Flows

| Flow | Endpoints | Verification |
|---|---|---|
| **Customer Online Booking Payment** | `POST /api/payments/razorpay/create-order` → Checkout → `POST /api/payments/razorpay/verify` (or `/api/bookings/confirm-payment`) | HMAC-SHA256 signature verification (`verifyRazorpayPaymentSignature`) |
| **Partner On-Site UPI / QR Collection** | `POST /api/payments/razorpay/partner-collect` (`mode: "qr"` fallback to payment link, or `mode: "upi"`) + poll `GET /api/bookings/payment-status` | Reconciles via `fetchRazorpayCapturedPayment` |
| **Partner Negative Wallet Settlement** | `POST /api/partners/wallet/pay/create-order` → hosted `/partners/wallet-pay?token=...` (`GET /api/partners/wallet/pay/checkout`) → `POST /api/partners/wallet/pay/verify` | 20m launch token TTL + HMAC signature verify |
| **Webhooks** | `POST /api/payments/razorpay/webhook` | `x-razorpay-signature` HMAC via `RAZORPAY_WEBHOOK_SECRET`; handles `payment.captured`, `payment_link.paid`, `qr_code.credited` |
| **Admin Refunds** | `POST /api/admin/bookings/refund` | Calls `processRazorpayRefund`; blocks duplicate `PROCESSED` |

## 2. Production Requirements
- Configure webhook URL `https://<domain>/api/payments/razorpay/webhook` for `payment.captured`, `payment_link.paid`, and `qr_code.credited`.
- **Important:** Local `website/.env` currently omits `RAZORPAY_*` keys—ensure they are configured in Vercel production/preview environments.
