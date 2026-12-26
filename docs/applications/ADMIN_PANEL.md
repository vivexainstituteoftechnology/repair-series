# Application Guide — Admin Panel (`admin-panel/`)

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **Framework:** Vite `^8.0.4` + React `19.2.0` + React Router `^7.14.0` · **Mount path:** `/admin`

---

## 1. Shell, State & Real-Time Alerts
- **Entry & Router (`src/App.jsx`):** Every route (except `/login`) is wrapped in `ProtectedRoute` → checks `session` and `canAccessPath(session.role, pathname)` → renders inside `AdminLayout`.
- **Global Store (`src/context/AppContext.jsx`):** Maintains live Firestore subscriptions for bookings, customers, technicians, categories, services, variations, banners, home sections, settings, metrics, and plays audio/browser alerts (`AdminNotificationBell`, `adminPush.js`, `alertSounds.js`, `soundDedupe.js`) for new/cancelled bookings.
- **Backend Bridge (`src/services/websiteApi.js`):** Sends Firebase-ID-token-authenticated POST requests to `website/` APIs (`VITE_WEBSITE_API_URL` / `websiteOrigin.js`).

---

## 2. Complete Role-Based Access Control Matrix (`src/utils/rbac.js`)

Roles stored in `adminUsers/{uid}.role` (active status required):

| Role Key | Label | Default Route | Allowed Paths |
|---|---|---|---|
| `superAdmin` | Super Admin | `/` | **All paths** (exclusive owner of `/platform-settings`, `/support-legal`, `/invoice-settings`, `/finance-reports`, `/partner-wallets`, `/service-areas`) |
| `technicianManager` | Technician Manager | `/technicians` | `/technicians`, `/peak-hours`, `/paused-jobs`, `/scheduling-settings`, `/support-chat` *(Note: `/partner-wallets` is listed in code at line 57 **but blocked** by the early `SUPER_ADMIN`-only check at line 43!)* |
| `bookingManager` | Booking Manager | `/bookings` | `/bookings`, `/paused-jobs`, `/location-history`, `/revisits`, `/invoices`, `/reviews`, `/notifications`, `/support-chat`, `/wall-panel/bookings`, `/wall-panel/employees`, `/wall-panel/designs` |
| `serviceManager` | Service Manager | `/services` | `/services`, `/coming-soon-services`, `/additional-services`, `/import-services`, `/offers`, `/banners`, `/home-sections`, `/coupons`, `/reviews`, `/wall-panel/designs` |
| `wallPanelManager` | Wall Panel Manager | `/wall-panel/bookings` | `/wall-panel/designs`, `/wall-panel/employees`, `/wall-panel/bookings` |
| `wallPanelEmployee` | Wall Panel Employee | `/wall-panel/my-jobs` | `/wall-panel/my-jobs` |
| `supportManager` *(legacy)* | Support Manager (legacy) | `/bookings` | `/bookings`, `/customers`, `/paused-jobs`, `/location-history`, `/revisits`, `/support-chat` |

---

## 3. Complete Page & Module Reference

| Nav Group | Route | Page Component | Capabilities (CRUD / Actions) |
|---|---|---|---|
| Main | `/` | `DashboardPage.jsx` | KPI cards, monthly revenue/payout charts (`recharts`), revisit analytics, weekly transactions. *(Shows `"Platform fee"` label inconsistency.)* |
| Main | `/bookings` | `BookingsPage.jsx` | Search, status dropdown + quick filter pills (**All, New, Assigned, In Progress, Paused, Overdue 48h+, Completed, Cancelled**), live active-booking count (excludes cancelled/completed/visit-only), create booking (with slot check), assign/unassign technician, cancel, reschedule, payment ops (`paid`/`unpaid`/`refunded`/clear request), **cancellation tracking panel** (initiator, reason, timestamp, reassignment history), **Generate Single-Use Start Code** (OTP fallback Option B), **Grant 24h Hold Exception** (overdue 48h+ bookings), invoice download/regenerate/resend, CSV export, geocode backfill, resolve extras/batch approvals. |
| Main | `/customers` | `CustomersPage.jsx` | Customer directory, booking history inspection. |
| Main | `/technicians` | `TechniciansPage.jsx` | Technician cards, `TechnicianVerificationDrawer` (KYC approve/reject/correction/suspend/reactivate via `/api/admin/partners/verify-kyc`), service category assignment (`PartnerApprovalServicesModal`), settlements section. |
| Catalog | `/services` | `ServicesPage.jsx` | Categories, service types, service categories, services, embedded/standalone variations CRUD, move items (`CatalogMoveModal`), convert variations (`ConvertVariationModal`), Cloudinary image field. |
| Catalog | `/additional-services` | `AdditionalServicesPage.jsx` | Add-on services & spare parts CRUD + CSV import/export. |
| Catalog | `/import-services` | `ImportServicesPage.jsx` | Bulk CSV service import (`papaparse`, `serviceCsvImport.js`). |
| Catalog | `/wall-panel/designs` | `WallPanelDesignsPage.jsx` | Wall Panel Studio (banners, categories, products, sections, live preview tabs). |
| Catalog | `/wall-panel/bookings` | `WallPanelBookingsPage.jsx` | Consultation bookings + employee assignment (`/api/wall-panel/admin/assign`). |
| Catalog | `/wall-panel/employees` | `WallPanelEmployeesPage.jsx` | Wall Panel field team management. |
| Catalog | `/wall-panel/my-jobs` | `WallPanelMyJobsPage.jsx` | Employee job console (arrived, consultation OTP, quotation submit, delivery OTP). |
| Operations | `/revisits` | `RevisitsPage.jsx` | Warranty revisit policy config (`constants/revisitPolicy.js`) and revisit tracking. |
| Operations | `/paused-jobs` | `PausedJobsPage.jsx` | Active paused visits and return-slot monitoring. |
| Operations | `/support-chat` | `SupportChatPage.jsx` | Embeds `chat-platform` `/support?sso=...&scope=support_console&embedded=1` iframe via `/api/chat/token`. |
| Operations | `/location-history` | `LocationHistoryPage.jsx` | Technician GPS tracking history. |
| Operations | `/service-areas` | `ServiceAreasPage.jsx` | Operational service area configuration & Gurgaon location data. |
| Operations | `/scheduling-settings` | `SchedulingSettingsPage.jsx` | Global `workingHours` (default 8–20), `travelBufferMinutes` (min 30), `slotIntervalMinutes` *(silently overridden to 15 on server)*, `maximumDailyBookings`. *(Missing `minAdvanceBookingMinutes` input.)* |
| Operations | `/peak-hours` | `PeakHoursPage.jsx` | Peak hour windows & partner ranking scores (`constants/rankingScores.js`). |
| Finance | `/invoices` | `InvoicesPage.jsx` | Generated invoices list, PDF download, regenerate, resend email. |
| Finance | `/finance-reports` | `FinanceReportsPage.jsx` | Financial analytics, revenue, commission & GST breakdown. |
| Finance | `/partner-wallets` | `PartnerWalletsPage.jsx` | Partner wallet balances, ledger inspection, cash settlement verification (`/api/admin/settlements/verify`), manual payout posting (`/api/admin/partners/payout`). |
| Finance | `/invoice-settings` | `InvoiceSettingsPage.jsx` | Company legal info, logo, signature, `gstEnabled`, `gstPercent`. |
| Marketing | `/home-sections` | `HomeSectionsPage.jsx` | Visual builder for both **Home Page** (`pageKey: 'home'`) and **Cleaning Page** (`pageKey: 'cleaning'`), mobile/desktop variants. |
| Marketing | `/coupons` | `CouponsPage.jsx` | Coupon codes (percentage/flat, maxDiscount, minOrderAmount, active toggle). |
| Marketing | `/banners` | `BannersPage.jsx` | Dynamic banner slides editor (`/offers` redirects here). |
| Marketing | `/reviews` | `ReviewsPage.jsx` | Review moderation (`published`/`hidden` via `/api/admin/reviews/moderate`). |
| Marketing | `/notifications` | `NotificationsPage.jsx` | Broadcast push sender (`/api/notifications/broadcast`) for customers/partners/all. |
| Config | `/platform-settings` | `PlatformSettingsPage.jsx` | Commission %, add-on fee %, spare-part commission %, legacy/customer fee config, visit-only charge, company UPI/bank settlement info. |
| Config | `/support-legal` | `SupportLegalPage.jsx` | Support contacts & legal policy text (Privacy, Terms, Refund). |
| Config | `/users` | `AdminUsersPage.jsx` | Admin accounts & role management (`adminUsers`). |
