# Application Guide — Customer Website (`website/`)

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **Framework:** Next.js `16.2.7` (App Router SSR + API Server) · **See also:** [CUSTOMER_APP.md](./CUSTOMER_APP.md), [API_REFERENCE.md](../backend/API_REFERENCE.md)

The `website/` application serves two roles simultaneously:
1. **Public Customer Storefront & Dashboard** (SEO-optimized SSR/CSR pages).
2. **Central Backend API Server** (`src/app/api/**`, 73 routes + 9 handlers) consumed by `website/`, `user-app1/`, `partner-app/`, and `admin-panel/`.

---

## 1. Root Shell & Global Providers (`src/app/layout.tsx`, `src/components/providers.tsx`)

Every page renders inside:
- `AppProviders`: Firebase Auth, `LocationProvider`, `CatalogProvider`, `CartProvider`, `ServiceModalProvider`, `NotificationProvider`, `AppSettingsProvider`, `GuestBrowseProvider`, `NotificationLiveToast`.
- `SplashScreen`: Session-gated boot overlay (`sessionStorage.getItem('rs_splash_shown')`), skipped for bots, `/service-areas`, `/wall-panel`, `/dev`.
- `CartDrawer`: Slide-over cart drawer with quantity updates, coupon input, related services slider, and bill summary (`Platform & Convenience Fee`).
- `ServiceDetailModal`: Global service detail sheet opened by clicking any service card (resets variation horizontal scroll & body scroll to start on every open).
- `SiteHeader` / `MobileAppHeader`: Sticky navigation with search, location picker, notifications bell, cart badge.
- `FloatingCartBar`: **Single global reusable add-to-cart success toast + bottom summary bar**, mounted once in `layout.tsx` (hidden on `/cart` and `/book`). Shows `"Added to cart: <service>"` for 3.5s on explicit add actions (250 ms deduplication guard).
- `Dock`: Mobile bottom tab navigation.

---

## 2. Complete Route Inventory (33 Pages)

| Route | Key Client File | Purpose & Key Features | Auth Required |
|---|---|---|---|
| `/` | `home-client.tsx` | Dynamic home page subscribed to `homeSections` (`pageKey: "home"`), `heroMarketplace`, `banners`, `spotlight`, FAQs, categories, service sliders. | No |
| `/cleaning` | `cleaning/cleaning-client.tsx` | Dynamic Cleaning vertical subscribed to `homeSections` (`pageKey: "cleaning"`) for `mobileWeb` & `desktopWeb`, with fallback cleaning slider. | No |
| `/categories` | `categories/categories-grid.tsx` | Grid of all active categories. | No |
| `/categories/[categoryId]` | `category-detail.tsx`, `category-services.tsx` | Category landing page with services, variations modal trigger, global cart-success popup. | No |
| `/services` | `services/services-grid.tsx` | Full searchable/filterable service catalog. | No |
| `/services/[serviceId]` | `service-detail.tsx` | Redirects active services into `openServiceModal(row)` on `/?service=<slug>`; redirects coming-soon services to `/coming-soon/[serviceId]`. *Note: contains stale `"90-minute window"` copy (see bug report).* | No |
| `/coming-soon/[serviceId]` | `coming-soon-detail.tsx` | Preview page for coming-soon catalog items. | No |
| `/[...catalog]` | `catalog-tree.tsx` | Catch-all hierarchical catalog route (`category/service-type/service-category`). | No |
| `/search` | `search/search-results.tsx` | Instant client-side catalog search (`src/lib/search/catalog-search.ts`) with rotating placeholders. | No |
| `/cart` | `cart/cart-page.tsx` | Multi-item cart, related cart services slider, coupon validation, `Platform & Convenience Fee` breakdown, checkout button. | No |
| `/cart/checkout` | `cart/checkout/cart-checkout.tsx` | Multi-step checkout: saved address / map pin / **Use Current Location** GPS reverse-geocode → date & rolling 15-min slot selection (8 AM–8 PM IST) → payment mode (Online Razorpay / Pay Later) → booking creation + queue trigger. | Yes |
| `/auth` | `auth/page.tsx` | Phone OTP sign-in (reCAPTCHA), Email sign-in, Create Account. | No |
| `/auth/forgot-password` | `forgot-password-form.tsx` | Password reset flow. | No |
| `/dashboard/profile` | `dashboard/profile/page.tsx` | Customer profile editing (`CompleteProfileGate`, `WelcomeNameModal`). | Yes |
| `/dashboard/addresses` | `dashboard/addresses/page.tsx` | Saved addresses CRUD with map pin picker. | Yes |
| `/dashboard/bookings` | `dashboard/bookings/my-bookings.tsx` | Customer booking history (active, upcoming, completed, cancelled). | Yes |
| `/dashboard/bookings/[bookingId]` | `booking-detail.tsx` | Live booking view: 6-stage timeline, `LivePartnerTracking`, `BookingStartFallbackApproval` (Option A OTP fallback), `BookingPauseApproval`, `BookingExtrasApproval` (original vs requested variations/spares), `BookingPaymentRequestBanner`, `BookingReschedulePanel`, cancel flow (2h policy), `BookingChatLauncher`, PDF invoice download, `ReviewModal`, warranty revisit claim. | Yes |
| `/wall-panel` | `wall-panel-client.tsx` | Dynamic Wall Panel storefront (`wallPanelBanners`, `wallPanelSections`, `wallPanelCategories`, `wallPanelProducts`). | No |
| `/wall-panel/category/[id]` | `wall-panel-category-client.tsx` | Wall Panel category products listing. | No |
| `/wall-panel/[productId]` | `wall-panel-product-client.tsx` | Product detail + `BookConsultationModal`. | No |
| `/wall-panel/bookings/[id]` | `wall-panel/bookings/[id]/page.tsx` | Consultation status, quotation Accept/Reject, OTP displays. | Yes |
| `/partners/wallet-pay` | `wallet-pay-client.tsx` | Public token-launched Razorpay checkout page for partners settling negative wallet balances. | Token (`?token=`) |
| `/cities/[city]`, `/service-areas`, `/service-areas/[areaSlug]`, `/service-areas/[areaSlug]/[serviceSlug]` | SEO pages | Local SEO pages (Gurgaon sectors & appliances); `next.config.ts` rewrites `/:applianceSlug/:areaSlug` → `/service-areas/:areaSlug/:applianceSlug`. | No |
| `/about`, `/contact`, `/privacy-policy`, `/terms`, `/refund`, `/delete-account`, `/offline` | Static / Legal | Company info, legal policies (loaded from `settings`), account deletion request info, PWA offline fallback. | No |

---

## 3. Redirects & Rewrites (`next.config.ts`)
- `/login` → `/auth` (308)
- `/auth/sign-up` → `/auth` (308)
- `/book` → `/services` (308)
- `/book/:serviceId*` → `/services/:serviceId*` (308)
- `/dashboard` → `/dashboard/profile` (308)
- `/category/:categoryId*` → `/categories/:categoryId*` (308)
- `/wall-panel/book` → `/wall-panel` (308)
- Rewrite: `/:applianceSlug(ac-repair|refrigerator-repair|washing-machine-repair|microwave-repair|chimney-repair|ro-repair|geyser-repair|tv-repair|appliance-repair)/:areaSlug` → `/service-areas/:areaSlug/:applianceSlug`.

---

## 4. State, Caching & PWA Behavior
- **Service Worker:** Registered via `src/components/service-worker-register.tsx` (`/sw.js`, `/firebase-messaging-sw.js`).
- **Offline public cache:** IndexedDB `rs_public_cache_v1` caches only allowlisted public catalog keys (`categories`, `services`, `banners`, `homeSections`, etc.) with `localStorage` fallback.
- **Session cleanup:** `src/lib/cache/session-cleanup.ts` clears private session keys on logout.
- **SEO:** `src/app/robots.ts`, `src/app/sitemap.ts`, `src/components/seo/json-ld.tsx`, `src/lib/seo/gurgaon-locations.ts`.
