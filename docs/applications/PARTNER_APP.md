# Application Guide — Partner Mobile App (`partner-app/`)

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **Framework:** Expo `^58` / React Native `0.88.1` · **Package ID:** `com.repairseries.partner` · **Scheme:** `repairseriespartner://`

---

## 1. Navigation & Boot Gates (`RootNavigator.tsx`, `MainTabNavigator.tsx`)

On launch, `PartnerSplashScreen` runs, followed by `PartnerBootSkeleton`, and `RootNavigator` selects one of three mutually exclusive stacks:

1. **Unauthenticated (`!user || !partnerDoc`)** → `Login` (`LoginScreen`), `Register` (`PartnerRegisterScreen`).
2. **Not Operational (`!isOperational`: KYC `pending`, `under_review`, `rejected`, `suspended`, `incomplete`)** → `PendingApproval` (`PendingApprovalScreen`), `Register` (resubmit KYC).
3. **Operational** → `MainTabs` (5 tabs) + 12 stack screens:
   - **Tabs:** `Dashboard`, `Jobs` (badge = `incomingRequests.length`), `Earnings`, `Target`, `Profile`.
   - **Global overlay:** `IncomingJobAlertModal` (accept / decline / view details).
   - **Stack Screens:** `JobDetail`, `RequestPayout`, `CashSettlement`, `BankTransfers`, `BankTransferDetail`, `Alerts`, `Calendar`, `TargetMetricDetail`, `MyHub`, `AppSettings`, `PartnerSupport`, `PartnerChat`.

> **Known Routing Bug:** `usePartnerNotifications.ts` calls `navigateToRoute("BookingDetail", { bookingId })`, which is not registered in `navigationRef.ts`'s `ROOT_ROUTES` (the screen is registered as `"JobDetail"`). Logged in [`BUGS_AND_ERRORS_REPORT.md`](../BUGS_AND_ERRORS_REPORT.md).

---

## 2. Complete Partner Lifecycle (36 Implemented Stages)

| # | Stage | Screen / Component | API / Firestore Operation | Validation & Failure Handling |
|---|---|---|---|---|
| 1 | Registration | `PartnerRegisterScreen` | Creates partner doc (`verificationStatus: "pending"`) + Firebase Auth user | Rules block self-escalation of `suspended`, `walletBalance`, `balancePaise`, `kycApproved`, or `approved`/`active` status |
| 2 | Login | `LoginScreen` | `POST /api/partners/auth/login` or `send-otp` + `verify-otp` → `signInWithCustomToken` | Rate-limited (10/10m login, 6/10m send-otp, 12/10m verify-otp) |
| 3 | KYC Submission | `PartnerRegisterScreen`, `DocumentUploader` | `POST /api/partners/upload-media` (multipart XHR) + `POST /api/partners/kyc/submit` (`save-draft` / `submit`) | Syncs legacy `kyc/bankDetails` & `kyc/aadhaar` subdocs; notifies admins |
| 4 | Admin Verification | Admin Panel (`TechniciansPage`) | `POST /api/admin/partners/verify-kyc` | Decisions: `approve`, `reject`, `request_correction`, `suspend`, `reactivate` |
| 5 | Account Activation | `AuthContext` | Real-time listener on `technicians/{uid}` | Unlocks `MainTabs` automatically when status becomes `approved`/`active` |
| 6 | Partner Profile | `ProfileScreen`, `MyHubScreen` | Reads `technicians/{uid}`, assigned hubs/radius/polygon | Operational details & language (`en`, `hi_hinglish`, `south_north`, `west_east`) |
| 7 | Service Category Assignment | Admin Panel → `technicians/{uid}` | `categoryId`, `categoryIds`, `services` blocks | Locks partner job dispatch **and** replacement/spare-part catalog |
| 8 | Booking Assignment | Backend dispatch | `technicians/{id}` + `bookings` query `where("technicianId", "==", partnerId)` | Category + working window + daily cap + distance ranking |
| 9 | Incoming Notification | `usePartnerNotifications`, `IncomingJobAlertModal` | Channel `new-booking-v2` (MAX, custom `booking_alert.wav`, `bypassDnd: true`) | 45s alert deduplication window |
| 10 | Accept / Reject | `IncomingJobAlertModal`, `BookingCard`, `JobDetailScreen` | `POST /api/bookings/assignment-response` (`accept`/`decline`/`timeout`) | Decline/timeout releases busy slots & triggers auto-reassignment |
| 11 | Booking Details | `JobDetailScreen` | Context + direct Firestore fallback `doc(db, "bookings", id)` | Displays service/variation image, customer bill, earning (only after completion), timeline |
| 12 | Customer Calling | `JobDetailScreen`, `JobsScreen`, `PartnerChatScreen` | `useServerCallGate` syncs `GET /api/server-time` | Unlocks **20 min before start** (`CALL_UNLOCK_BEFORE_MINUTES = 20`); locked tap shows Hindi/Hinglish popup w/ unlock IST time. *(See bug report for gaps in `chat-platform` call-target & plain-text phone display.)* |
| 13 | Navigation | `BookingCard`, `JobsScreen`, `JobDetailScreen` | `Linking.openURL`: `maps://?daddr=...` (iOS), `google.navigation:q=...` (Android), web Google Maps fallback | Active live GPS travel watch runs while `PARTNER_ON_THE_WAY` |
| 14 | Job Start Check | `JobDetailScreen` | Local `overdueHoldBooking` + GPS 500 m check (`verifyPartnerWithinBookingRadius`) | Blocks if another started/paused booking is unresolved **>48 hours** (opens `"Open Booking"` alert) |
| 15 | Live Start Photo | `StartJobPhotoModal` | `ImagePicker.launchCameraAsync` → `POST /api/partners/upload-media` (`kind: "booking-start"`) | Camera-only (no gallery). *Bug: `photoUrl` state not reset on close.* |
| 16 | OTP Verification | `OtpInputModal` | `POST /api/bookings/send-start-otp` (30s cooldown) → `POST /api/bookings/start-job` | 15m TTL, 5 max attempts, timing-safe check; **also supports `"OTP nahi mila?"`** Option A (last-4 + customer app confirm) & Option B (admin 6-digit single-use code) |
| 17 | Service Replacement | `ServiceAndSparePartsModal` (`main` tab) | Queries active `services` & `variations` strictly filtered to booking's `categoryId` | Detail popup resets scroll to top; backend validates `403 CATEGORY_MISMATCH` |
| 18 | Spare-Parts Selection | `ServiceAndSparePartsModal` (`spare` tab) | Queries active `additionalServices` strictly filtered to booking's `categoryId` | Empty state shown if no category items; backend validates every item |
| 19 | Customer Approval | `POST /api/bookings/propose-changes` | Sets `lifecycleStatus: ADDITIONAL_APPROVAL`; sends customer push + admin alert | Blocks normal completion while `extrasApprovalRequest.status === "pending"` |
| 20 | New Quote | `JobDetailScreen` rejected state | Light-green **Send New Quote** button grouped inside bottom footer beside Visit-Only slider | Re-opens `ServiceAndSparePartsModal`; sets `isEdit: true` |
| 21 | Quote Rejection | `JobDetailScreen` | Reads `extrasApprovalRequest.status === "rejected"` + rejection reason | Normal Complete Booking slider is completely hidden; only Send New Quote + Visit-Only slider shown |
| 22 | Visit-Only Closure | `SlideToAction` ("Slide to Close as Visit Only") | `POST /api/bookings/close-visit-only` (`CASH` / `ONLINE`) | 0% company commission, 100% visit charge to partner. *(CRITICAL bug: `ONLINE` credits wallet without Razorpay check!)* |
| 23 | Job Pause | `PauseJobModal` | `GET /api/bookings/partner-free-slots` → camera photo → `POST /api/bookings/pause-request` | Requires damaged-part photo & valid free future slot |
| 24 | Job Resume | `ResumeJobModal` | Camera photo → `POST /api/bookings/resume-job` | Only valid on `Paused` jobs |
| 25 | Completion Photos | `CompleteJobPhotosModal` | Camera-only → `POST /api/bookings/completion-photos` (1–8 photos) | If already paid, finalizes booking immediately |
| 26 | Payment Collection | `PaymentCollectionModal` | Cash: `POST /api/bookings/collect-cash`; UPI/QR: `POST /api/payments/razorpay/partner-collect` + poll `GET /api/bookings/payment-status` | Generates Razorpay QR or Payment Link; cash uses idempotency key |
| 27 | Invoice Generation | Backend pipeline | Triggered automatically on finalized completion | Cloudinary PDF + Resend email |
| 28 | Wallet | `WalletContext`, `EarningsScreen` | `GET /api/partners/wallet?limit=40` | Shows positive/negative balance (paise & rupees), ledger, 6-month series |
| 29 | Earnings | `EarningsScreen`, `TargetScreen`, `TargetMetricDetailScreen` | Aggregated from `GET /api/partners/wallet` & `partnerMetrics.ts` | Job-by-job earning breakdown |
| 30 | Commission | Read-only display | Comes from booking `financeSnapshot` | Partner payout is on service/add-ons/spares minus respective commission % (never from fee/GST) |
| 31 | Settlement | `CashSettlementScreen` | `POST /api/partners/settlements/submit` OR Razorpay debt checkout (`wallet/pay/create-order` → hosted checkout URL) | Cash proof requires Admin verification (`/api/admin/settlements/verify`) |
| 32 | Payout Requests | `RequestPayoutScreen`, `BankTransfersScreen`, `BankTransferDetailScreen` | `POST /api/partners/payout-request` | Validated against `balancePaise` minus open `PENDING`/`APPROVED` requests |
| 33 | Booking Cancellation | `CancelBookingModal` in `JobDetailScreen` | `POST /api/bookings/partner-cancel` | 6 reasons + `"Other"` details + 2-step confirmation; blocked on completed/visit-only/cancelled/paid |
| 34 | Booking History | `JobsScreen` (`PuraHua` tab) | `completedJobs` + `cancelledJobs` (merged with `bookingCancellations` listener) | Partner still sees bookings they cancelled even after reassignment |
| 35 | Notifications | `AlertsScreen`, `PartnerLiveNotificationsList` | `technicians/{id}/notifications` + FCM/Expo tokens | Tap routes to `JobDetail` (watch for `"BookingDetail"` bug noted above) |
| 36 | Profile & Settings | `AppSettingsScreen`, `PartnerSupportScreen`, `PartnerChatScreen` | Language switch, API base URL override (`AsyncStorage`), support call/WhatsApp, chat SSO | `PartnerChatScreen` opens `${chatOrigin}/?sso=...` via `Linking.openURL` |

---

## 3. Permissions (`app.json`)
- **Android:** `CAMERA`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `FOREGROUND_SERVICE`, `POST_NOTIFICATIONS`, `VIBRATE`, `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`.
- **iOS:** `UIBackgroundModes: ["remote-notification"]`, `NSLocationWhenInUseUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`.
