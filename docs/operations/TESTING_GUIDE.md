# Testing & Verification Guide — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24

## 1. Automated Verification Commands

```bash
# Website unit tests (31+ test files via tsx --test)
cd website
npm test

# TypeScript typechecks
cd website && npx tsc --noEmit
cd user-app1 && npx tsc --noEmit
cd partner-app && npx tsc --noEmit
cd chat-platform && npm run typecheck

# Admin Panel production build
cd admin-panel && npm run build
```

> **Windows PowerShell tip:** Use `npm.cmd` / `npx.cmd` if `.ps1` script execution is restricted.

### Verified Baseline (2026-12-24)
- `website`: `tsc --noEmit` **0 errors**; unit test suite **238/240** on full run (1 skipped, 1 outdated `8AM-6PM` assertion subsequently updated), then `durationSlots.test.ts` + `policyImprovements.test.ts`: **17/17 passed**.
- `user-app1`: `tsc --noEmit` **0 errors**.
- `partner-app`: `tsc --noEmit` **0 errors**.
- `admin-panel`: `vite build` **passed** (`dist/` generated in ~14s).

## 2. Existing Test Suites (`website/src/**/*.test.ts`)
- **Booking & Slots:** `durationSlots.test.ts`, `slot-allocation.test.ts`, `policyImprovements.test.ts` (20-min call gate, 48h hold, partner cancel eligibility), `cancellationPolicy.test.ts`, `locationCheck.test.ts`, `partnerServices.test.ts`, `client-assign.test.ts`, `instantBookingQueue.test.ts`.
- **Pricing & Finance:** `cartPricing.test.ts`, `visibleCharges.test.ts`, `commercialInvoice.test.ts`, `approvalSnapshot.test.ts`, `extraServiceQty.test.ts`, `server/finance/finance.test.ts`, `server/finance/cartPricing.test.ts`, `server/finance/partnerPayoutExtras.test.ts`.
- **Payments & Storage:** `partnerWallet.test.ts`, `adminPayout.test.ts`, `settlementDisplay.test.ts`, `keys.test.ts`, `validate.test.ts`, `invoiceView.test.ts`.
- **Auth, Notifications, Wall Panel, Reviews:** `phone.test.ts`, `auth.partner.test.ts`, `rateLimit.test.ts`, `outbox.test.ts`, `notifications.test.ts`, `wall-panel.test.ts`, `reviews.test.ts`.

## 3. Manual End-to-End Device QA Checklist
1. Partner cancels eligible booking → customer & admin receive push/inbox alerts; booking reassigns or stays `FINDING_PARTNER`; partner sees it under `Pura Hua` history.
2. Call button disabled >20 min before start → Hindi/Hinglish alert shows exact unlock IST time → auto-enables at exact `-20m` threshold.
3. Variation horizontal list opens at item #1 on Website, Customer App, and Partner App (including reopening the same service).
4. Add-to-cart toast appears once on Home, Cleaning, Category, Search, Service Details, and Related Slider.
5. AC booking restricts replacement services and spare parts to AC category both in UI and via tampered API payload (`403`).
6. Rejected quote shows grouped light-green **Send New Quote** + **Slide to Close as Visit Only** with Complete Booking slider hidden (verify on narrow <360px Android width).
7. Normal OTP, Option A (last-4 + customer app confirm), Option B (admin 6-digit single-use code), and wrong fallback attempts.
8. Booking held >48h blocks starting another job with `"Open Booking"` navigation; future scheduled bookings do NOT block.
9. Admin Panel `Cancelled` & `Overdue 48h+` filters, initiator/reason/timestamp display, active count exclusion.
10. Rolling 15-min slots extend to 8:00 PM IST (e.g. 7:00–8:00 PM for 60-min service; no 7:30–8:30 PM), preserving 30m advance & 30m travel buffer.
