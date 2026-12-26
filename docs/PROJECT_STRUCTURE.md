# Project Structure — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · Complete annotated map of `D:\repair-series`.

## 1. Repository Root (`D:\repair-series`)

| Path | Type | Purpose |
|---|---|---|
| `vercel.json` | Config | Root Vercel multi-service config routing `/admin` → `admin-panel` and `/*` → `website`. |
| `.easignore` | Config | Ignores unnecessary directories during Expo EAS uploads. |
| `check-sections.js` | Utility Script | Standalone diagnostic script for inspecting Firestore `homeSections`. |
| `website/` | App (Own `.git`!) | Customer Website (Next.js 16 SSR) + **central backend API server** (73 routes). Note: has its own nested `.git/` directory separate from root `.git/`. |
| `user-app1/` | App | Customer Mobile App (Next.js static export + Capacitor 7 Android/iOS). |
| `partner-app/` | App | Partner / Technician Mobile App (Expo 58 + React Native 0.88). |
| `admin-panel/` | App | Internal Operations Dashboard (Vite 8 + React 19). |
| `chat-platform/` | Microservice | Isolated real-time chat & support console (Next.js 16 + Firebase Functions). |
| `refrence-image/` | Assets | Design reference screenshots/images (non-code). |
| `docs/` | Docs | This complete technical documentation suite. |

---

## 2. `website/` (Customer Website + Central Backend)

Total files under `website/src/`: **426** (109 exclusive to `website/`).

| Directory / File | Role | Purpose & Key Dependencies |
|---|---|---|
| `next.config.ts` | Config | `serverExternalPackages`, image `remotePatterns`, SEO redirects (`/login`, `/book`, `/category`, `/dashboard`) & `/appliance/:area` rewrites. |
| `firestore.rules` | Security | Firestore rules for the main `repair-series` Firebase project. |
| `src/app/layout.tsx` | Entry | Root shell mounting `AppProviders`, `SplashScreen`, `CartDrawer`, `ServiceDetailModal`, `SiteHeader`, `MobileAppHeader`, `SiteFooter`, global `FloatingCartBar`, `Dock`. |
| `src/app/globals.css` | Styling | Tailwind v4 theme variables, `Open Sans` font, light/dark tokens. |
| `src/app/api/**` | Backend | **73 `route.ts` + 9 sibling `handler.ts` files** (see [backend/API_REFERENCE.md](./backend/API_REFERENCE.md)). |
| `src/app/**/page.tsx` | Frontend | 33 App Router pages (Home, Cleaning, Categories, Services, Coming Soon, Search, Cart, Checkout, Auth, Dashboard, SEO Service Areas, Wall Panel, Legal, Offline). |
| `src/components/booking/` | Frontend | `booking-success-modal.tsx` and booking UI widgets. |
| `src/components/booking-extras-approval.tsx` | Frontend | Customer approval/rejection card showing original vs replacement service + variations + spare parts. |
| `src/components/booking-pause-approval.tsx` | Frontend | Customer approval/rejection card for partner pause request + damaged-part photo + return slot. |
| `src/components/booking-start-fallback-approval.tsx` | Frontend | Customer explicit confirmation card for Option A OTP fallback start request. |
| `src/components/booking-payment-request.tsx` | Frontend | Online payment prompt banner for pending payments. |
| `src/components/booking-reschedule.tsx` | Frontend | Rescheduling UI with 2-hour policy check and real-time slots. |
| `src/components/cart/` | Frontend | `cart-drawer.tsx`, `related-cart-services.tsx`. |
| `src/components/chat/booking-chat-launcher.tsx` | Frontend | Fetches SSO token from `/api/chat/token` and embeds `chat-platform` iframe. |
| `src/components/home/` | Frontend | `floating-cart-bar.tsx` (single global add-to-cart toast/bar), `dynamic-home-sections.tsx`, `hero-marketplace.tsx`, `promo-banner.tsx`, `service-sections.tsx`, `spotlight-section.tsx`, `how-it-works-and-faq.tsx`. |
| `src/components/services/` | Frontend | `service-detail-modal.tsx` (horizontal variation selector w/ scroll reset), `add-to-cart-button.tsx`, `urban-service-card.tsx`, `service-carousel.tsx`, `service-slider.tsx`, `service-price.tsx`. |
| `src/components/live-partner-tracking.tsx` | Frontend | Polls `/api/bookings/tracking` and displays live partner ETA/map link. |
| `src/context/` | State | `cart-context.tsx`, `catalog-context.tsx`, `location-context.tsx`, `notification-context.tsx`, `service-modal-context.tsx`, `app-settings-context.tsx`, `guest-browse-context.tsx`. |
| `src/lib/booking/` | Shared Domain | `lifecycle.ts`, `scheduling.ts`, `slots.ts`, `slot-allocation.ts`, `technician-slots.ts`, `duration.ts`, `cancellationPolicy.ts`, `cancellationReasons.ts`, `callEligibility.ts`, `holdPolicy.ts`, `locationCheck.ts`, `completeBookingPipeline.ts`, `create-booking.ts`, `allocation.ts`, `reschedule.ts`, `revisit.ts`, `types.ts`. |
| `src/lib/pricing/` | Shared Finance | `cartPricing.ts` (v3 category-tier fee & visiting charge), `buildLocalQuote.ts`, `approvalSnapshot.ts`, `visibleCharges.ts`. |
| `src/lib/server/finance/` | Backend Finance | `calculateTransaction.ts` (v1), `.v2.ts`, `.v3.ts`, `fromBooking.ts`, `settings.ts`, `discount.ts`, `money.ts`, `catalogPrice.ts`, `loadCoupon.ts`, `idempotency.ts`. |
| `src/lib/server/assignment/` | Backend Dispatch | `assignPartner.ts`, `multiCategoryAssignment.ts`, `assignmentQueue.ts`, `busySlots.ts`, `bookingItems.ts`, `schedulingConfig.ts`, `assignmentLog.ts`. |
| `src/lib/server/` | Backend Core | `auth.ts`, `adminAccess.ts`, `partner-auth.ts`, `holdPolicyCheck.ts`, `rateLimit.ts`, `chat-sync.ts`, `cors.ts`, `http.ts`, `userFirestore.ts`, `phone-identity.ts`. |
| `src/lib/notifications/` | Backend + Web | `send.ts`, `admin-notify.ts`, `push.ts`, `web-push.ts`, `copy.ts`, `outbox.ts`, `outbox-policy.ts`. |
| `src/lib/invoice/server/` | Backend PDF | `buildInvoiceData.js`, `commercialInvoice.js`, `renderPdf.js`, `assembleInvoice.ts`. |
| `src/lib/payments/` | Backend Payments | `applyVerifiedPayment.ts`, `client-checkout.ts`, Razorpay helpers & partner wallet helpers. |
| `src/lib/storage/` | Storage | `cloudinary.ts`, `keys.ts`, `kinds.ts`, `validate.ts`, `invoicePdf.ts`, `optimize-image.ts`. |

---

## 3. `user-app1/` (Customer Mobile App — Capacitor 7)

Total files under `user-app1/src/`: **324** (234 identical to `website/`, 83 diverged, 7 mobile-only).

| Mobile-Exclusive / Key Path | Purpose |
|---|---|
| `capacitor.config.ts` | `appId: "com.repairseries.app"`, `webDir: "out"`, native plugins config. |
| `next.config.ts` | Static export (`output: "export"`, `trailingSlash: true`, `images.unoptimized: true`). |
| `android/`, `ios/` | Native Capacitor platform projects (`google-services.json` present). |
| `src/components/capacitor-provider.tsx` | Patches `window.fetch` for API calls, hides native SplashScreen, configures StatusBar & Keyboard, binds Android `backButton`, displays foreground push toast. |
| `src/components/mobile-auth-gate.tsx` | Forces sign-in on non-public routes after splash screen. |
| `src/lib/capacitor-api.ts` | `resolveMobileApiUrl()` + `nativeSafeFetch()` using `CapacitorHttp.request()` on native platforms. |
| `src/lib/notifications/push-client.ts` | Native FCM registration, `booking-updates` Android channel, foreground dispatch, tap deep-linking. |
| `src/lib/location/device-gps.ts` | `@capacitor/geolocation` wrapper with browser fallback. |
| `src/lib/network/online-check.ts` | `@capacitor/network` connectivity helper. |

---

## 4. `partner-app/` (Partner Mobile App — Expo 58 / RN 0.88)

| Path | Type | Purpose |
|---|---|---|
| `App.tsx`, `index.js` | Entry | App root wrapping providers (`Auth`, `Language`, `Booking`, `Wallet`) & `RootNavigator`. |
| `app.json`, `eas.json` | Config | Bundle ID `com.repairseries.partner`, permissions, notification sound `booking_alert.wav`, EAS build profiles. |
| `src/config/env.ts`, `theme.ts` | Config | API URL auto-resolution, Firebase client config, copper/slate design tokens. |
| `src/navigation/` | Navigation | `RootNavigator.tsx` (3 auth/KYC gates), `MainTabNavigator.tsx` (5 tabs + `IncomingJobAlertModal`), `navigationRef.ts`. |
| `src/context/` | State | `AuthContext.tsx`, `BookingContext.tsx` (live jobs + cancellation history + 48h hold check), `WalletContext.tsx`, `LanguageContext.tsx`. |
| `src/hooks/` | Hooks | `usePartnerNotifications.ts`, `useServerCallGate.ts` (server-synced 20-min call gate). |
| `src/services/` | Services | `apiClient.ts` (`PartnerApi` + XHR multipart uploads), `firebase.ts`, `calendarService.ts` (12 slots, 8 AM–8 PM IST), `chatService.ts`, `locationService.ts` (500 m check + live watch), `mediaUpload.ts`, `notificationService.ts`, `partnerMetrics.ts`. |
| `src/screens/auth/` | Screens | `LoginScreen.tsx`, `PartnerRegisterScreen.tsx`, `PendingApprovalScreen.tsx`. |
| `src/screens/dashboard/` | Screens | `DashboardScreen.tsx`. |
| `src/screens/jobs/` | Screens | `JobsScreen.tsx` (4 tabs: Aane Wala, Baaki Hai, Follow Up, Pura Hua), `JobDetailScreen.tsx` (full on-site execution console). |
| `src/screens/earnings/` | Screens | `EarningsScreen.tsx`, `RequestPayoutScreen.tsx`, `CashSettlementScreen.tsx`, `BankTransfersScreen.tsx`, `BankTransferDetailScreen.tsx`. |
| `src/screens/calendar/` | Screens | `CalendarScreen.tsx`. |
| `src/screens/alerts/` | Screens | `AlertsScreen.tsx`. |
| `src/screens/target/` | Screens | `TargetScreen.tsx`, `TargetMetricDetailScreen.tsx`. |
| `src/screens/chat/` | Screens | `PartnerChatScreen.tsx`. |
| `src/screens/profile/` | Screens | `ProfileScreen.tsx`, `MyHubScreen.tsx`, `AppSettingsScreen.tsx`, `PartnerSupportScreen.tsx`. |
| `src/components/booking/` | Components | `BookingCard.tsx`, `StatusBadge.tsx`, `StartJobPhotoModal.tsx`, `OtpInputModal.tsx` (+ `"OTP nahi mila?"` fallback), `ServiceAndSparePartsModal.tsx` (category-locked), `PauseJobModal.tsx`, `ResumeJobModal.tsx`, `CompleteJobPhotosModal.tsx`, `PaymentCollectionModal.tsx`, `CancelBookingModal.tsx`. |
| `src/components/common/` | Components | `SlideToAction.tsx`, `Button.tsx`, `Card.tsx`, `DocumentUploader.tsx`, `GoogleMapPicker.tsx`, `Header.tsx`, `AppImage.tsx`, `PartnerSplashScreen.tsx`, etc. |
| `src/i18n/` | Localization | `en.ts`, `hi_hinglish.ts`, `south_north.ts`, `west_east.ts`. |

---

## 5. `admin-panel/` (Admin Dashboard — Vite 8 + React 19)

| Path | Type | Purpose |
|---|---|---|
| `vite.config.js`, `index.html` | Config | Vite bundler setup (built to `dist/`). |
| `src/App.jsx` | Entry | React Router v7 routes guarded by `ProtectedRoute` + `canAccessPath` RBAC. |
| `src/context/AppContext.jsx` | State | Central Firestore subscriptions, mutations, booking alerts/sounds, dashboard `metrics`. |
| `src/components/Layout.jsx` | Shell | Collapsible sidebar (6 grouped nav sections), top search bar, dark mode toggle, `AdminNotificationBell`. |
| `src/utils/rbac.js` | Security | 6 active roles (+ legacy `supportManager`), path access rules, default landing routes. |
| `src/pages/` | Pages | 29+ pages covering Dashboard, Bookings, Customers, Technicians, Services, Additional Services, Import Services, Reviews, Banners, Home Sections, Coupons, Peak Hours, Scheduling Settings, Paused Jobs, Location History, Service Areas, Revisits, Invoices, Invoice Settings, Finance Reports, Partner Wallets, Notifications, Platform Settings, Support & Legal, Admin Users, Support Chat, and 4 Wall Panel pages. |
| `src/services/` | Services | `firestore.js`, `websiteApi.js`, `websiteOrigin.js`, `cloudinary.js`, `csv.js`, `serviceCsv{Import,Export}.js`, `additionalServiceCsv{Import,Export}.js`, `geocode.js`, `invoiceFunctions.js`, `schedulingSettings.js`, `technicianBusySlots.js`, `technicianKyc.js`, `technicianTransactions.js`, `adminPush.js`, `bookingNotifications.js`, `storageUpload.js`, `catalogMigration.js`, `catalogMove.js`. |

---

## 6. `chat-platform/` (Isolated Messaging Microservice)

| Path | Type | Purpose |
|---|---|---|
| `firestore.rules`, `firestore.indexes.json` | Security/DB | Isolated rules enforcing `participantIds`, `revokedPartnerIds`, and blocking client reads of `privateContacts`. |
| `functions/src/index.ts` | Cloud Functions | `onMessageCreated` (preview sync + FCM multicast) and `onConversationParticipantUpdated` (evicts revoked partners' presence docs). |
| `src/app/page.tsx`, `embed/page.tsx`, `support/page.tsx` | Pages | `ChatWorkspace` in full, iframe-embed, and support-console modes. |
| `src/app/api/**` | Backend | 12 API routes (`auth/session`, `conversations/**`, `health`, `push/register`, `support/assign`, `uploads/cloudinary`). |
| `src/lib/` | Core | `sso.ts`, `auth.ts`, `booking-sync.ts`, `cloudinary.ts`, `firebase-{admin,client}.ts`, `notifications.ts`, `rate-limit.ts`, `cors.ts`, `categories.ts`, `types.ts`. |
