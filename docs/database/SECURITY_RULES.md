# Firestore Security Rules Analysis

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · Source files: [website/firestore.rules](file:///D:/repair-series/website/firestore.rules) and [chat-platform/firestore.rules](file:///D:/repair-series/chat-platform/firestore.rules)

---

## 1. Main Project Rules (`website/firestore.rules`)

### Helper Functions
- `isSignedIn()` — `request.auth != null`
- `isOwner(uid)` — signed in and `request.auth.uid == uid`
- `isActiveAdmin()` — signed in and `adminUsers/{uid}` exists with `status == 'active'`
- `partnerStatusUnescalated()` — prevents partners from changing `suspended`, `walletBalance`, `balancePaise`, `kycApproved`, or elevating `verificationStatus`/`accountStatus`/`status` into `approved`/`active`/`verified`.

### Collection Rule Summary

| Pattern | Read | Create | Update | Delete | Risk Assessment |
|---|---|---|---|---|---|
| `adminUsers/{uid}` | owner / admin | admin | admin | admin | OK |
| `categories`, `serviceCategories`, `services`, `additionalServices`, `serviceTypes`, `variations`, `banners`, `homeSections`, `homeConfigurations`, `offers`, `faqs` | **public (`true`)** | admin | admin | admin | OK for public catalog |
| `coupons/{docId}`, `settings/{docId}` | **public (`true`)** | admin | admin | admin | **Medium Risk:** exposes private promo codes and internal invoice/UPI settings (`settings/invoice`, `settings/general`) publicly. |
| `wallPanelBanners/Categories/Products/Sections/Designs` | public | admin | admin | admin | OK |
| `customers/{uid}` | owner / admin | owner / admin | owner / admin | owner / admin | OK |
| `technicians/{techId}` | **public (`true`)** | admin / owner (pending only) | admin / owner (`partnerStatusUnescalated`) | admin | **High Risk:** exposes all partner documents publicly; `partnerStatusUnescalated` misses `kyc.status`, `rating`, `reviewCount`, `completedBookings`, `role`, `commissionPercent`, `isVerified`. |
| `technicians/{techId}/busySlots/{slotId}` | public | admin / **any signed-in user** with non-empty `bookingId` | same | same | **High Risk:** any signed-in user can create/update/delete ANY partner's busy slots (schedule DoS). |
| `technicians/{techId}/transactions`, `payoutRequests` | owner / admin | admin | admin | admin | OK |
| `technicians/{techId}/kyc/{docId}` | owner / admin | **owner / admin** | **owner / admin** | **owner / admin** | **High Risk:** partner can overwrite own KYC approval docs directly. |
| `bookingTracking/{bookingId}` | admin / customer / assigned partner | admin | admin | admin | OK |
| `bookings/{bookingId}` | admin / customer / `technicianId` / in `cancelledPartnerIds` | signed-in with `customerId == uid` | admin / **customer (ANY field!)** | admin | **CRITICAL Risk:** customers can directly update `paymentStatus`, `amount`, `status`, `extrasApprovalRequest.status`, `startFallbackRequest.status`, `holdPolicyOverride`, `companyCommission`, etc., and create bookings with arbitrary status/amount! |
| `bookings/{bookingId}/startFallbackLogs/{logId}` | admin | deny | deny | deny | OK (server-only writes) |
| `bookingCancellations/{docId}` | admin / `partnerId` / `customerId` | deny | deny | deny | OK (server-only writes) |
| `partnerAssignmentQueue/{bookingId}` | **any signed-in** / admin | admin / signed-in if booking missing or owned | same | admin | **Medium Risk:** overly broad read/write on queue. |
| `partnerWallets/{techId}` (+ subcollections) | owner / admin | admin | admin | admin | OK |
| `reviews/{reviewId}` | public | **any signed-in** with `customerId == uid` | admin | admin | **Medium Risk:** does not verify booking completion ownership. |
| `wallPanelBookings/{id}` | admin / customer / employee | admin | admin | admin | OK |
| `wallPanelEmployees/{empId}` | owner / admin | admin | admin | admin | OK |
| `*/notifications/{notifId}` | owner / admin | admin | owner (only `read`, `readAt`) / admin | admin | OK |
| `adminNotifications`, `bookingNotificationOutbox` | admin | admin | admin | admin | OK |
| `broadcastNotifications` | any signed-in | admin | admin | admin | OK |
| `notificationDeliveries` | admin | deny | deny | deny | OK |
| Default catch-all `/{document=**}` | deny | deny | deny | deny | OK |

---

## 2. Isolated Chat Rules (`chat-platform/firestore.rules`)

Significantly tighter than the main project:
- `privateContacts/{convId}`: **deny all** client reads/writes (raw phone numbers served only via authenticated `call-target` API).
- `chatUsers/{uid}`: read self or support/admin; write denied (Admin SDK only).
- `pushTokens/{id}`, `rateLimits/{id}`: deny all client access.
- `auditLogs/{id}`: support/admin read; write denied.
- `conversations/{convId}`: read by support/admin or active participant (must be in `participantIds` and **NOT** in `revokedPartnerIds`); all client writes denied.
- `conversations/{convId}/messages/{msgId}`: read by active participant/support; create restricted to allowed types (`text`, `image`, `audio`, `location`), `senderId == request.auth.uid`, max text 4000 chars; update/delete denied.
- `conversations/{convId}/presence/{uid}`: read by active participant/support; owner create/update only.
