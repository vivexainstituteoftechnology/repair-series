# Payments, Pricing Formulas, Wallet & Invoices — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **Primary Files:** `website/src/lib/pricing/*`, `website/src/lib/server/finance/*`, `website/src/lib/invoice/server/*`, `website/src/lib/booking/freeze-economics.ts`

All financial math executes in **integer paise** (`1 INR = 100 paise`) using half-away-from-zero rounding (`Math.round`). Customer-facing fee terminology is standardized to **`Platform & Convenience Fee`** *(with 4 remaining inconsistent strings tracked in [`BUGS_AND_ERRORS_REPORT.md`](../BUGS_AND_ERRORS_REPORT.md)).*

---

## 1. Local Cart Pricing (`cartPricing.ts` — v3 Quote)

Used synchronously on client & server checkout (no network round-trip):
- **`serviceAmount`** = `Σ (unitPrice × quantity)` (max qty `99`).
- **Category-Wise `Platform & Convenience Fee` tiers** (grouped by `categoryId`; `itemCount = Σ quantity` in category):
  - `1 item` → **10%**
  - `2 items` → **7%**
  - `≥ 3 items` → **5%**
  - `categoryFee = round(categorySubtotalPaise × rate / 100)`, allocated proportionally via `Math.floor` with rounding remainder on the **last line of that category**.
- **Visiting Charge Threshold:**
  - `VISITING_CHARGE_RUPEES = 99`, `VISITING_CHARGE_THRESHOLD_RUPEES = 100`
  - Applies **₹99** if `0 < serviceAmount < ₹100`, otherwise **₹0** (placed on first billable line).
- **Discount (Coupons):** `percentage` (`round(base × pct / 100)` capped at `maxDiscount`) or `flat`, honoring `minOrderAmount`. Applies to `serviceAmount + convenienceFee` on the first billable line (**visiting charge excluded**).
- **GST in v3:** **0%** (disabled).
- **Example:** 2 AC items × ₹1,000 = ₹2,000 service → 7% fee = **₹140** → Visiting = **₹0** → Total = **₹2,140**. (Partner @ 30% commission: `₹2,000 × 30% = ₹600` company commission; **₹1,400** partner payout; **₹740** total company revenue.)

---

## 2. Server Transaction Finance Versions (`v1` / `v2` / `v3`)

| Rule | `v1` (Legacy / Frozen) | `v2` (Exclusive GST) | `v3` (Current New Quotes) |
|---|---|---|---|
| **Customer Payable** | `max(0, service + visit + addons − discount)` | `netService + additional + spare + taxableFee + GST` | `service + additional + spare + convenienceFee + visitingCharge − discount` |
| **Discount Base** | `service + visit` | `service + convenienceFee` | `service + convenienceFee` (`visit` excluded) |
| **GST Logic** | Inclusive back-calc (`round(inc × 100 / (100+pct))`), 50/50 CGST/SGST | Exclusive only when `settings/invoice.gstEnabled === true` on `taxableFee` | **Disabled (`gstAmount = 0`)** |
| **Commission Split** | `%` on service + `%` on add-ons | `%` on service + `%` on add-ons + `%` on spares *(fallback: add-on %)* — never from fee/GST | Same as v2 + `visitingCharge` goes to company |

**Version Resolution (`formulaVersionFromBooking`):** Explicit `financeFormulaVersion` / `financeSnapshot.formulaVersion` → else if `economicsSnapshotAt != null` use `v1` → else if quoted fee fields present use `v2` → else `v1`.

**Live Settings Mapping (`settings.ts`):**
- `settings/general.platformCommissionPercent` → service commission %
- `settings/general.addonFeePercent` → additional service commission %
- `settings/general.sparePartCommissionPercent` → spare part commission % (falls back to `addonFeePercent`)
- `settings/general.customerPlatformFeeType` / `customerPlatformFeeValue` → customer fee (default fixed ₹0)
- `settings/invoice.gstEnabled` (default `false`) + `gstPercent` (default `18`)

---

## 3. Economics Snapshot Freezing (`freezeBookingEconomics`)

Runs in a Firestore **transaction** and is strictly **idempotent**:
- No-op unless `booking.status === "Completed"` and `booking.economicsSnapshotAt == null`.
- Computes `financeFromBooking` using current `settings/general` & `settings/invoice` and writes `financeSnapshot`, `economicsSnapshotAt: serverTimestamp()`, and `financeCalculatedAt`.
- Future reads return the stored `financeSnapshot` verbatim, protecting historical reports from later commission/GST changes.

---

## 4. Partner Wallet, Cash Settlements & Payouts

- **`partnerWallets/{partnerId}`:** Stores `balancePaise` (integer paise).
  - **Online payment completed:** Credits partner's net earning (`+partnerEarning`).
  - **Cash collected by partner:** Partner holds customer's cash; company debits `companyCommission + convenienceFee + visitingCharge` → balance can go **negative** (debt owed to company).
  - **Settling negative balance:** Either upload bank/UPI proof (`POST /api/partners/settlements/submit` → Admin verifies via `/api/admin/settlements/verify`) **OR** pay online via Razorpay hosted checkout (`/api/partners/wallet/pay/{create-order,verify}`).
  - **Withdrawing positive balance:** `POST /api/partners/payout-request` (checks `balancePaise` minus open `PENDING`/`APPROVED` requests) → Admin fulfills via `/api/admin/partners/payout`.
- **Ledger & Idempotency:** Every mutation writes a `walletLedger/{key}` entry guarded by `paymentEvents/{key}` (`rzp:{id}`, `cash:{bookingId}:{uid}`, `visit_only:{bookingId}`, `settlement_clear:{submissionId}`).

---

## 5. Commercial Invoices (`website/src/lib/invoice/server/*`)

- Single-page non-tax PDF rendered via `pdfkit` (`renderPdf.js`), uploaded to Cloudinary, linked on `bookings.invoicePdfUrl` & `invoices/{id}`, and emailed via Resend.
- **Known invoice bugs:** (1) `Helvetica` built-in font lacks Unicode `₹` glyph (`U+20B9`); (2) `commercialInvoice.js` omits `spareParts`, `discountAmount`, and explicit `Visit Only` closure lines. See [`BUGS_AND_ERRORS_REPORT.md`](../BUGS_AND_ERRORS_REPORT.md).
