# Database & Firestore Schema — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · Verified from source code queries/writes across all 5 apps.

There are **two completely separate Firebase projects**:
1. **Main Project (`repair-series`)** — Operational marketplace DB.
2. **Chat Project (`chat-platform`)** — Isolated messaging DB.

---

## 1. Main Firebase Project (`repair-series`) Collections

### Core User & Auth Collections

| Collection | Doc ID | Key Fields & Types | Read / Write |
|---|---|---|---|
| `adminUsers/{uid}` | Firebase Auth UID | `role` (`superAdmin`, `technicianManager`, `bookingManager`, `serviceManager`, `wallPanelManager`, `wallPanelEmployee`, legacy `supportManager`), `status` (`"active"`/`"inactive"`/`"suspended"`), `active` (bool), `fcmToken(s)`, `expoPushToken(s)` | R: owner/admin · W: admin |
| `adminUsers/{uid}/notifications/{id}` | Auto ID | `eventType`, `title`, `body`, `bookingId`, `link`, `read`, `createdAt` | R: owner/admin · W: Admin SDK (owner may mark `read`/`readAt`) |
| `customers/{uid}` | Firebase Auth UID | `name`/`displayName`, `phone`/`phoneNumber`/`mobile`, `email`, `address`, `savedAddresses[]`, `fcmToken(s)`, `expoPushToken(s)` | R/W: owner/admin |
| `customers/{uid}/notifications/{id}` | Auto ID | `eventType`, `type`, `title`, `body`, `bookingId`, `link`, `data`, `read`, `createdAt`, `delivery` | R: owner/admin · W: Admin SDK (owner marks `read`) |
| `technicians/{techId}` | Firebase Auth UID | `name`, `phone`/`mobile`/`contactNumber`, `email`, `categoryId`, `primaryCategoryId`, `categoryIds[]`, `categories[]`, `services[]` (structured category/type/subcat blocks), `serviceRadius`, `location`/`latitude`/`longitude`, `workingHours` (`{ startHour, endHour, startMin, endMin }`), `workStartHour`, `workEndHour`, `verificationStatus` (`pending`/`under_review`/`approved`/`rejected`), `accountStatus` (`active`/`suspended`/`inactive`), `status`, `shiftStatus` (`Available`/`Busy`/`Offline`), `suspended` (bool), `kyc` (`{ status, step, documentStatus, ... }`), `personal`, `address`, `identity`, `bank`, `professional`, `rating`, `reviewCount`, `hubs`/`assignedHubs`, `preferredLanguage`, `fcmToken(s)`, `expoPushToken(s)`, `auditLog[]` | R: **public (`true`)** · W: admin / restricted owner |
| `technicians/{techId}/busySlots/{docId}` | `{YYYY-MM-DD}_{slotIndex}` (`slotIndex` 1–12 for 8 AM–8 PM IST) | `date`, `slotIndex`, `status` (`"busy"`), `reason` (`"booking"`/`"manual"`/`"paused_return"`), `source`, `bookingId`, `bookedWindows[]` (`{ bookingId, startMin, endMin, durationMinutes, bufferMinutes }`), `durationHours`, `createdAt` | R: public · W: admin / calendar API / booking locks |
| `technicians/{techId}/transactions/{txId}` | `visit_only_{bookingId}` / auto | `id`, `type`, `bookingId`, `bookingCode`, `serviceName`, `amount`, `partnerEarning`, `companyCommission`, `paymentMethod`, `status`, `createdAt` | R: owner/admin · W: admin / Admin SDK |
| `technicians/{techId}/payoutRequests/{reqId}` | Auto ID | `partnerId`, `amountPaise`, `amountRupees`, `status` (`PENDING`/`APPROVED`/`REJECTED`/`PAID`), `createdAt` | R: owner/admin · W: Admin SDK |
| `technicians/{techId}/kyc/{docId}` | `bankDetails`, `aadhaar`, etc. | Legacy KYC subdocs synced by `/api/partners/kyc/submit` | R/W: owner/admin *(see security audit!)* |
| `technicians/{techId}/notifications/{id}` | Auto ID | Same shape as customer notifications | R: owner/admin · W: Admin SDK (owner marks `read`) |

---

### Bookings & Operations Collections

| Collection | Doc ID | Key Fields & Types |
|---|---|---|
| `bookings/{bookingId}` | Auto ID | **Identity:** `bookingCode`, `customerId`, `userId`, `customerName`, `customerPhone`, `technicianId`, `technicianName`, `technicianPhone`, `excludedTechnicianIds[]`, `cancelledPartnerIds[]`. **Service:** `serviceId`, `serviceName`, `categoryId`, `serviceTypeId`, `serviceCategoryId`, `variationId`, `variationName`/`serviceVariationTitle`, `variationImage`, `serviceImage`, `bookingItems[]`, `partnerAssignments[]`, `isRevisit`, `parentBookingId`. **Schedule:** `scheduledAt`, `dateTime`, `scheduledSlotDate`/`scheduleDateKey`/`date`, `scheduledSlotIndex`, `scheduledSlotLabel`, `scheduledStartMin`, `scheduledEndMin`, `durationMinutes`, `reservedSlotIndices[]`. **State:** `status` (`New`, `Pending`, `Assigned`, `InProgress`, `Started`, `Paused`, `Completed`, `Visit Only`, `Cancelled`), `lifecycleStatus` (19 states), `assignmentStatus`, `assignmentOfferedAt`, `assignmentRespondedAt`, `findingPartnerSince`, `onTheWayAt`, `arrivedAt`, `jobStartedAt`, `completedAt`, `updatedAt`, `createdAt`. **Address/GPS:** `address`, `latitude`, `longitude`. **Photos:** `startPhoto` (`{ url, capturedAt, source }`), `completionPhoto`, `completionPhotos[]`. **OTP & Fallback:** `otp`, `otpGeneratedAt`, `otpLastSentAt`, `otpExpiresAt`, `otpAttemptCount`, `fallbackAttemptCount`, `startFallbackRequest` (`{ id, status, method, requestedBy, startPhotoUrl, requestedAt, expiresAt }`), `adminStartFallbackCode` (`{ codeHash, bookingId, generatedBy, generatedAt, expiresAt, used, attemptCount }`), `startVerification`. **Hold Policy:** `holdPolicyOverride`, `holdPolicyExceptionUntil`, `holdPolicyExceptionBy`, `holdPolicyExceptionReason`. **Changes & Pause:** `extrasApprovalRequest`, `changeRequestHistory[]`, `additionalServices[]`, `addOnServices[]`, `spareParts[]`, `replacedService`, `pauseRequest`, `currentPause`, `pauseHistory[]`, `visitOnlyClosure`. **Cancellation:** `cancellationReason`/`cancelReason`, `cancelledBy`, `cancelledByRole`, `cancelledByUid`, `cancelledPartnerId`, `cancelledAt`, `cancellationHistory[]`, `lastPartnerCancellation`. **Finance:** `amount`, `servicePrice`/`serviceSubtotal`/`serviceAmount`, `originalBookingAmount`, `convenienceFee`/`customerConvenienceFee`/`quotedConvenienceFee`, `visitingCharge`, `discountAmount`, `gstAmount`, `finalAmount`/`totalAmount`/`finalBookingAmount`/`quotedFinalAmount`/`customerTotal`, `platformFeePercent`, `platformFeeAmount`/`platformCommission`, `partnerEarning`/`technicianEarning`/`partnerPayout`, `companyCommission`/`companyEarnings`, `financeFormulaVersion` (`v1`/`v2`/`v3`), `financeSnapshot`, `approvalPriceSnapshot`, `economicsSnapshotAt`, `financeCalculatedAt`. **Payment & Invoice:** `payment` (`{ status, method, amount, paidAt, verifiedAt, razorpayOrderId, razorpayPaymentId }`), `paymentStatus`, `paymentMethod`, `paymentRequest`, `paymentReceipt`, `paymentRequired`, `refundStatus`, `refundId`, `invoiceId`, `invoiceNumber`, `invoicePdfUrl`. **Review:** `hasReview`, `reviewId`, `customerRating`, `customerReview`, `ratedAt`. |
| `bookings/{bookingId}/startFallbackLogs/{logId}` | Auto ID | `bookingId`, `partnerId`, `customerId`/`adminId`, `method`, `outcome`, `expiresAt`, `createdAt` |
| `bookingCancellations/{docId}` | Auto ID | `bookingId`, `bookingCode`, `serviceName`, `customerId`, `partnerId`, `partnerName`, `cancelledBy`, `reason`, `details`, `reasonDisplay`, `previousStatus`, `previousLifecycleStatus`, `reassignedFlow`, `finalBookingStatus`, `cancelledAt`, `createdAt` |
| `bookingTracking/{bookingId}` | Booking ID | `customerId`, `technicianId`, `lat`, `lng`, `accuracyMeters`, `heading`, `speed`, `active`, `updatedAt`, `updatedAtMs` |
| `partnerAssignmentQueue/{bookingId}` | Booking ID | Pending instant/queued booking assignment entries |

---

### Catalog, CMS & Settings Collections

| Collection | Purpose |
|---|---|
| `categories/{docId}` | Top-level appliance/service categories (used by services, partners, convenience tiers, dispatch) |
| `serviceTypes/{docId}` | Mid-level hierarchy under categories |
| `serviceCategories/{docId}` | Sub-category level |
| `services/{docId}` | Main services (`name`/`title`, `slug`, `categoryId`, `serviceTypeId`, `serviceCategoryId`, `price`, `duration`, `hasVariations`, `variations[]`, `keyPoints[]`, `processSteps[]`, `revisitPolicy`, `rating`, `reviewCount`, `ratingDistribution`, `isActive`/`active`/`status`, `previewStatus`) |
| `variations/{docId}` | Standalone variation docs (`serviceId`, `title`, `price`, `originalPrice`, `imageUrl`, `duration`, `status`) merged with embedded `services.variations[]` |
| `additionalServices/{docId}` | Spare parts & add-on services (`title`/`name`, `price`, `categoryId`/`categoryIds`, `imageUrl`, `isActive`/`status`) |
| `banners/{docId}` | Dynamic banners (`websiteImage`, `mobileImage`, placement sections, CTA links) |
| `homeSections/{docId}` | Visual section builder docs (`pageKey`: `'home'` or `'cleaning'`, device variant configs) |
| `homeConfigurations/{docId}`, `heroMarketplace/{docId}` | Hero & home chrome settings |
| `offers/{docId}`, `coupons/{docId}` | Coupon rules (`code`, type `percentage`/`flat`, value, `maxDiscount`, `minOrderAmount`, active/expiry) |
| `faqs/{docId}` | Public FAQ entries |
| `reviews/{docId}` | Verified booking reviews (`bookingId`, `serviceId`, `technicianId`, `customerId`, `rating`, `comment`, `status`: `published`/`hidden`) |
| `settings/{docId}` | Docs: **`general`** (`platformCommissionPercent`, `addonFeePercent`, `sparePartCommissionPercent`, `customerPlatformFeeType`, `customerPlatformFeeValue`, `visitOnlyCharge`, `visitingCharge`, `googleReviewUrl`, company UPI/bank settlement info), **`invoice`** (`gstEnabled`, `gstPercent`, company legal details, logo, signatureUrl), **`scheduling`** (`workingHours: { startHour, endHour }`, `travelBufferMinutes`, `minAdvanceBookingMinutes`, `slotIntervalMinutes`, `maximumDailyBookings`), **`app`** |

---

### Financial, Notification & Wall Panel Collections

| Collection | Doc ID | Key Fields / Purpose |
|---|---|---|
| `partnerWallets/{techId}` | Partner UID | `partnerId`, `balancePaise` (can be negative when cash collected > earnings), `totalEarnedPaise`, `updatedAt` |
| `walletLedger/{key}` | Idempotency key (`visit_only:{id}`, etc.) | `transactionId`, `partnerId`, `bookingId`, `bookingCode`, `serviceName`, `type` (`PARTNER_EARNING`, `COMPANY_SHARE_DEBIT`, `SETTLEMENT_CLEARING`, `VISIT_ONLY_EARNING`), `direction` (`CREDIT`/`DEBIT`), `amountPaise`, `amountRupees`, `companyCommissionPaise`, `paymentMethod`, `openingBalancePaise`, `closingBalancePaise`, `createdAt` |
| `cashSettlements/{partnerId}_{date}` | `{partnerId}_{YYYY-MM-DD}` | Daily cash due / settled tracking |
| `settlementSubmissions/{id}` | Auto / timestamp ID | Partner remittance proof (`amountPaise`, `paymentReference`, `proofUrl`, `status`: `PENDING`/`VERIFIED`/`REJECTED`) |
| `partnerWalletPayments/{id}` | Auto ID | Razorpay wallet debt settlement intents (`checkoutToken` 20m TTL, `orderId`, `partnerId`, `amountPaise`, `status`) |
| `paymentEvents/{idempotencyKey}` | e.g. `rzp:{id}`, `cash:{bookingId}:{uid}`, `visit_only:{bookingId}`, `settlement_clear:{subId}` | Atomic idempotency marker preventing double wallet credits |
| `invoices/{id}` | Auto / booking ID | `bookingId`, `invoiceNumber`, `pdfUrl`/`cloudinaryUrl`, `emailStatus` (`sent`/failed) |
| `adminNotifications/{id}` | Auto ID | Admin bell inbox (`eventType`, `category`, `title`, `body`, `bookingId`, `read`, `readBy[]`) |
| `broadcastNotifications/{id}` | Auto ID | Admin broadcast campaigns (`audience`, `status`, `stats`) |
| `notificationDeliveries/{dedupeKey}` | Sanitized dedupe key | Deduplication log (`eventType`, `sentAt`, `result`) |
| `bookingNotificationOutbox/{id}` | Auto ID | Failed notification retry queue drained by `/api/notifications/process-outbox` |
| `wallPanelBanners`, `wallPanelCategories`, `wallPanelProducts`, `wallPanelSections`, `wallPanelDesigns` | Auto ID | Wall Panel catalog & studio CMS |
| `wallPanelBookings/{id}` | Auto ID | Consultation bookings, assigned employee, OTPs, quotation lines, status |
| `wallPanelEmployees/{uid}` | UID | Wall Panel field employee roster |

---

## 2. Isolated Chat Firebase Project (`chat-platform`)

| Collection | Purpose |
|---|---|
| `chatUsers/{uid}` | Synced user profile (`role`, `name`) |
| `conversations/{convId}` | `type`, `bookingId`, `participantIds[]`, `revokedPartnerIds[]`, `lastMessageAt`/`Text`/`Type`/`SenderId` |
| `conversations/{convId}/messages/{msgId}` | `senderId`, `type` (`text`, `image`, `audio`, `location`), `text` (max 4000), media URL, location |
| `conversations/{convId}/presence/{uid}` | Typing/online presence (deleted by Cloud Function when partner is added to `revokedPartnerIds`) |
| `privateContacts/{convId}` | Raw customer/partner phone numbers (all client reads/writes denied; served only via `call-target` API) |
| `pushTokens/{tokenDocId}` | FCM push tokens (server-only) |
| `rateLimits/{id}` | Rate limiting counters (server-only) |
| `auditLogs/{id}` | Audit logs (support/admin read only) |
