# Security Audit — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · No secrets are included. See also [`BUGS_AND_ERRORS_REPORT.md`](../BUGS_AND_ERRORS_REPORT.md).

## 1. Strong Security Controls Already Present
- **Centralized API auth (`website/src/lib/server/auth.ts`):** Verifies Firebase ID tokens server-side with role resolution and booking ownership checks.
- **Timing-safe secrets & OTP checks:** `crypto.timingSafeEqual` used on start OTP, OTP fallback phone digits, admin 6-digit code SHA-256 hashes, and `chat-platform` SSO HMAC assertions.
- **Rate limiting (`rateLimit.ts`):** Applied to partner auth endpoints (login/send-otp/verify-otp), Maps proxies (60/60s), and OTP fallback endpoints (10/10m per UID).
- **Isolated chat data plane (`chat-platform/firestore.rules`):** Blocks all client reads of `privateContacts`, enforces `revokedPartnerIds` eviction, validates message types/lengths.
- **Magic-byte upload validation (`storage/validate.ts`):** Validates real image/PDF headers before storing in Cloudinary.
- **Server-only audit logs:** `bookingCancellations`, `bookings/*/startFallbackLogs`, `notificationDeliveries`, and `partnerWallets` deny client writes.
- **Idempotency ledger:** `paymentEvents/{key}` prevents double credits from Razorpay retries/webhooks and cash double-taps.
- **Dual-role safety:** `requirePartnerBookingAccess` checks assignment membership so partner+customer dual accounts work securely.

## 2. Critical & High Security Weaknesses Identified
*(Full details, file paths, lines, and fixes in [`BUGS_AND_ERRORS_REPORT.md`](../BUGS_AND_ERRORS_REPORT.md).)*

1. **[CRITICAL] `website/firestore.rules:131-134`:** Customers can directly create/update **any field** on their own `bookings` doc (`paymentStatus`, `amount`, `status`, `extrasApprovalRequest`, `startFallbackRequest`, `holdPolicyOverride`, `companyCommission`).
2. **[CRITICAL] `close-visit-only/route.ts:42, 117-118, 224-233`:** Partner passing `paymentMethod: "ONLINE"` credits `partnerWallets` with zero Razorpay verification.
3. **[HIGH] `chat-platform/src/app/api/conversations/[id]/call-target/route.ts:76-87`:** Returns raw `tel:+91...` phone numbers to partners without checking the 20-minute pre-booking gate.
4. **[HIGH] `website/firestore.rules:70, 83-92, 106`:** Public reads of `technicians/{id}`; any signed-in user can modify any partner's `busySlots`; partners can overwrite their own `kyc/{docId}` subdocs.
5. **[HIGH] `partner-collect/route.ts` & `applyVerifiedPayment.ts` & `propose-changes` `skip: true`:** Missing guards against `pending`/`rejected` quote and `visit only` states.
6. **[MEDIUM] In-memory rate limiter:** `rateLimit.ts` stores buckets per serverless instance (not globally shared across Vercel instances).
7. **[MEDIUM] Photo URL validation:** `start-job`, `start-fallback/request`, and `completion-photos` accept any `https?://` URL rather than enforcing Cloudinary domain/ownership.
8. **[MEDIUM] RBAC mismatch (`admin-panel/src/utils/rbac.js:43 vs 57`):** `/partner-wallets` early-return blocks `technicianManager` despite being listed in its allowlist.
9. **[MEDIUM] Publicly readable `coupons` and `settings`:** Exposes promo codes and internal UPI/invoice settings to unauthenticated readers.
10. **[MEDIUM] Plain-text customer phone on `JobDetailScreen`:** Shown visually before the 20-minute calling window opens.
11. **[LOW] Unauthenticated `partner-app` hardcoded Firebase client config:** Normal for Firebase public web config, though best moved to env vars for environment separation.
