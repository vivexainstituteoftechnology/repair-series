# Project Overview — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **See also:** [ARCHITECTURE.md](./ARCHITECTURE.md), [TECH_STACK.md](./TECH_STACK.md)

## 1. What Is Repair Series?

**Repair Series** is a doorstep home-appliance repair and interior **Wall Panel** service marketplace operating in India (configured operating cities in `partner-app/src/config/env.ts`: **Gurugram**, **Hyderabad**, and **Aligarh**, with deep local SEO landing pages specifically for Gurugram locations).

The platform connects three user groups—**Customers**, **Service Partners / Technicians**, and **Operations Admins** (plus Wall Panel specialists)—through four primary applications and one isolated real-time chat microservice:

1. **Customer Website (`website/`)** — Public SEO-indexed storefront, booking flow, customer dashboard, **AND the central Next.js backend API server** serving all four applications.
2. **Customer Mobile App (`user-app1/`)** — Capacitor 7 static-export Android/iOS wrapper mirroring the website storefront with native Firebase Phone Auth, Push Notifications, Geolocation, Network detection, Splash Screen, and hardware Back Button handling.
3. **Partner Mobile App (`partner-app/`)** — Expo 58 / React Native 0.88 field-technician app for KYC onboarding, incoming job alerts, calendar availability, GPS arrival checks, live job-start/completion photos, OTP + secure OTP fallback verification, category-locked service/spare-part quotes, pause/resume visits, payment collection, wallet/earnings, settlements, payout requests, and cancellation.
4. **Admin Panel (`admin-panel/`)** — Vite 8 + React 19 internal operations dashboard mounted at `/admin` (via root `vercel.json`) with role-based access control covering bookings, partners, KYC, customers, catalog, dynamic home/cleaning screen builders, banners, coupons, peak hours, scheduling, invoices, finance reports, partner wallets, revisits, paused jobs, wall panel studio, and broadcast notifications.
5. **Isolated Chat Platform (`chat-platform/`)** — Separate Next.js 16 + Firebase project + Cloud Functions microservice for booking chats and customer/partner support tickets, authenticated via short-lived HMAC-SHA256 SSO assertions minted by `website/src/app/api/chat/token/route.ts`.

---

## 2. Two Product Verticals

### A. Home Appliance Repair & Cleaning Services (Core Vertical)
- **Catalog hierarchy:** `categories` → `serviceTypes` / `serviceCategories` → `services` → `variations` (embedded array and/or standalone `variations` collection) + `additionalServices` (add-ons & spare parts).
- **Dynamic pages:** Home (`/`), Cleaning (`/cleaning`), Categories (`/categories/[categoryId]`), Search (`/search`), Coming Soon (`/coming-soon/[serviceId]`), and Gurugram SEO area/service pages (`/service-areas/...`, `/cities/[city]`).
- **Booking model:** Rolling 15-minute start intervals within 8:00 AM–8:00 PM IST working hours, minimum 30-minute advance booking, minimum 30-minute travel buffer between partner jobs, multi-category cart splitting, and server-side atomic slot locking (`technicians/{id}/busySlots/{YYYY-MM-DD}_{slotIndex}`).
- **On-site execution:** GPS proximity check (500 m radius) → mandatory live start photo → 4-digit OTP (or secure fallback) → optional category-locked service replacement / spare-part quote → customer approve/reject → if rejected: send new quote **or** close as Visit Only (0% commission) → optional job pause/resume with return slot reservation → mandatory live completion photos → cash / Razorpay UPI / QR collection → economics freeze → PDF invoice + email.

### B. Wall Panel Consultation & Installation Vertical
- **Catalog:** `wallPanelBanners`, `wallPanelCategories`, `wallPanelProducts`, `wallPanelSections`, `wallPanelDesigns`.
- **Separate lifecycle:** `CONSULTATION_PENDING` → `ASSIGNED` → `ARRIVAL_OTP_PENDING` → `CONSULTATION_IN_PROGRESS` → `QUOTATION_PENDING_CUSTOMER` → `QUOTATION_ACCEPTED` / `QUOTATION_REJECTED` → `DELIVERY_IN_PROGRESS` → `DELIVERY_OTP_PENDING` → `COMPLETED`.
- Managed by dedicated roles (`wallPanelManager`, `wallPanelEmployee`) via `/api/wall-panel/**` routes and dedicated Admin Panel pages (`/wall-panel/*`).

---

## 3. Core Actors & Roles

| Actor | App Used | Auth Method | Primary Collection |
|---|---|---|---|
| **Customer** | `website/`, `user-app1/` | Firebase Phone OTP (native on Capacitor) or Email/Password | `customers/{uid}` |
| **Service Partner (Technician)** | `partner-app/` | Phone/Email + Password or Email OTP → Firebase Custom Token | `technicians/{uid}` |
| **Admin / Super Admin / Managers** | `admin-panel/` | Firebase Auth + active `adminUsers/{uid}` doc with `role` | `adminUsers/{uid}` |
| **Wall Panel Employee** | `admin-panel/` (`/wall-panel/my-jobs`) | Firebase Auth + `adminUsers` role `wallPanelEmployee` | `wallPanelEmployees/{uid}` |
| **Support Staff (Chat)** | `admin-panel/` (`/support-chat`) → `chat-platform/` | HMAC SSO assertion exchanging for Chat Firebase Custom Token | `chatUsers/{uid}` (chat DB) |

> **Dual-role accounts:** In `website/src/lib/server/auth.ts`, if a UID exists in **both** `technicians/{uid}` and `customers/{uid}`, `requireApiCaller` returns role `"customer"`. Partner booking endpoints deliberately use `requirePartnerBookingAccess` (checking `technicianId` / `partnerAssignments` membership rather than `caller.role === "technician"`) so dual-profile accounts can execute assigned jobs.

---

## 4. Key Architectural Principles Found in Code

1. **Centralized API hub:** All server-side business logic, Firebase Admin SDK writes, Razorpay calls, Cloudinary signed uploads, Google Maps proxies, and PDF invoice generation live exclusively inside `website/src/app/api/**`.
2. **Authoritative server-side financial math:** Monetary calculations use integer paise (`1 INR = 100 paise`) with versioned calculators (`v1`, `v2`, `v3`). Completed bookings freeze `financeSnapshot` + `economicsSnapshotAt` permanently.
3. **Isolated chat data plane:** `chat-platform/` uses its own Firebase project, Firestore rules, Cloudinary account, and Cloud Functions to isolate messaging scale, phone-number privacy (`privateContacts`), and security rules.
4. **Offline-safe public caching:** Both `website/` and `user-app1/` use IndexedDB allowlist caching (`rs_public_cache_v1`) exclusively for public catalog data—never auth tokens, KYC, bookings, or payments.
5. **Known architectural risk:** `user-app1/src/` duplicates ~317 source files from `website/src/` (234 identical, 83 diverged) rather than sharing a workspace package. See [applications/CUSTOMER_APP.md](./applications/CUSTOMER_APP.md) and [operations/MAINTENANCE_GUIDE.md](./operations/MAINTENANCE_GUIDE.md).
