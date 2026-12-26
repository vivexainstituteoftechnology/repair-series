# Authentication & Authorization — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **Primary Files:** [auth.ts](file:///D:/repair-series/website/src/lib/server/auth.ts), [partner-auth.ts](file:///D:/repair-series/website/src/lib/server/partner-auth.ts), [adminAccess.ts](file:///D:/repair-series/website/src/lib/server/adminAccess.ts), [chat-sync.ts](file:///D:/repair-series/website/src/lib/server/chat-sync.ts)

---

## 1. Server API Verification Flow (`requireApiCaller`)

1. **Internal Service Token (`tryInternalAuth`):** Checks `Authorization: Bearer <token>` against `NOTIFY_INTERNAL_SECRET`, `NOTIFY_SECRET`, and `CRON_SECRET`. Never accepts `NEXT_PUBLIC_*` secrets. Returns `{ uid: "internal", role: "internal" }`.
2. **Firebase ID Token Verification:** Calls `getAdminAuth().verifyIdToken(token)`. If Admin SDK credentials fail (`adminCredentialFailure`), falls back to Firebase Identity Toolkit REST verification (`verifyIdTokenWithApiKey`).
3. **Role Resolution (Order matters!):**
   - If `adminUsers/{uid}` exists with `status === "active"` → `{ uid, role: "admin" }`.
   - Else if **both** `technicians/{uid}` and `customers/{uid}` exist → `{ uid, role: "customer" }`.
   - Else if `technicians/{uid}` exists → `{ uid, role: "technician" }`.
   - Else → `{ uid, role: "customer" }`.

### Helper Guards
- `requireAdminOrInternal(caller)` — allows only `admin` / `internal`.
- `assertAdminPanelCaller` — verifies active `adminUsers/{uid}` doc & role.
- `callerOwnsBooking(caller, booking)` — `booking.customerId === caller.uid`.
- `callerIsAssignedPartner(caller, booking)` — matches `booking.technicianId` OR `booking.partnerAssignments[].partnerId`.
- `requirePartnerBookingAccess(caller, booking)` — allows `admin`, `internal`, or `callerIsAssignedPartner` (works for dual customer+technician accounts!).
- `assertActivePartnerAccount(db, caller)` — blocks suspended/inactive/unapproved partners from operational mutations.
- `assertBookingAccess(caller, booking)` — allows `admin`, `internal`, owner, or assigned partner.

---

## 2. Client Authentication Methods

| App | Method | Flow |
|---|---|---|
| `website/` | Phone OTP (Firebase reCAPTCHA) or Email/Password | Standard Firebase Web SDK + `/api/auth/resolve-identity` |
| `user-app1/` | Native Phone OTP (`@capacitor-firebase/authentication`) | Native SMS verify → `POST /api/auth/resolve-identity` (`issueCustomToken: true`) via `nativeSafeFetch` → `signInWithCustomToken` into Web SDK |
| `partner-app/` | Phone/Email + Password **or** Email OTP | `POST /api/partners/auth/login` or `send-otp` + `verify-otp` → returns Firebase `customToken` → `signInWithCustomToken` |
| `admin-panel/` | Firebase Email/Password | Requires active `adminUsers/{uid}` doc; `ProtectedRoute` enforces `rbac.js` |
| `chat-platform/` | HMAC-SHA256 SSO Assertion | Client calls `POST /api/chat/token` on `website/` → exchanges assertion at `POST /api/auth/session` on `chat-platform/` for a Chat-project Firebase Custom Token (`{ role }`) |

---

## 3. Chat SSO Signing Protocol

Format: `base64url(JSON(payload)).base64url(HMAC-SHA256(encoded, CHAT_INTEGRATION_SECRET))`  
Verified with `crypto.timingSafeEqual`.
- Client tokens: **300 s** TTL, payload `{ uid, role, name, phone?, iat, exp, booking? }`.
- Server-to-server booking sync (`X-Chat-Signature`): **120 s** TTL, signed as `system_booking_sync` (`role: "support"`).
