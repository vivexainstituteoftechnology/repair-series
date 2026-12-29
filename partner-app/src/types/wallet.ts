export interface WalletLedgerEntry {
  id: string;
  partnerId: string;
  bookingId?: string;
  bookingCode?: string;
  serviceName?: string;
  label?: string;
  type: "PARTNER_EARNING" | "COMPANY_SHARE_DEBIT" | "SETTLEMENT_CLEARING" | "credit" | "debit" | string;
  direction?: "CREDIT" | "DEBIT";
  amountPaise: number;
  amountRupees?: number;
  serviceEarningPaise?: number;
  spareEarningPaise?: number;
  serviceCommissionPaise?: number;
  spareCommissionPaise?: number;
  balanceImpact?: number;
  openingBalancePaise?: number;
  closingBalancePaise?: number;
  balanceAfterPaise?: number;
  paymentMethod?: string;
  reason?: string;
  createdAt?: string | { seconds: number; nanoseconds: number };
}

export interface TodaySettlement {
  id?: string;
  partnerId?: string;
  dateKey?: string;
  settlementDate?: string;
  collectedCashPaise?: number;
  totalCashCollectedPaise?: number;
  partnerPayoutPaise?: number;
  companySharePaise?: number;
  companyShareDuePaise?: number;
  amountRemittedPaise?: number;
  amountOutstandingPaise?: number;
  netRemittanceDuePaise?: number;
  status?: "PENDING" | "SUBMITTED" | "VERIFIED" | "SETTLED" | string;
  lastSubmissionId?: string;
  submissionStatus?: string;
}

export interface PayoutRequest {
  id: string;
  amount: number;
  amountPaise?: number;
  status: "PENDING" | "APPROVED" | "REJECTED" | "PAID";
  walletBalancePaise?: number;
  createdAt?: string | { seconds: number; nanoseconds: number };
  processedAt?: string | { seconds: number; nanoseconds: number };
}

export interface EarningsSummary {
  todayEarningsRupees: number;
  thisWeekEarningsRupees: number;
  thisMonthEarningsRupees: number;
  lifetimeEarningsRupees: number;
  mainServiceEarningsRupees: number;
  sparePartsEarningsRupees: number;
  commissionDeductedRupees: number;
  completedJobsCount: number;
  cashCollectedCount: number;
  onlinePaidCount: number;
}

export interface CompanySettlementInfo {
  companyName: string;
  upiId?: string;
  paymentQrUrl?: string;
  bankName?: string;
  accountHolder?: string;
  accountNumber?: string;
  ifscCode?: string;
}

export interface MonthlyEarningBar {
  monthKey: string;
  label: string;
  amountRupees: number;
  jobsCount: number;
}

export interface JobEarningEntry {
  bookingId: string;
  bookingCode: string;
  serviceName: string;
  variationName?: string;
  customerName: string;
  completedAtMs: number;
  dateKey?: string;
  customerTotalRupees: number;
  partnerEarningRupees: number;
  paymentMethod: string;
  paymentMode?: "CASH" | "ONLINE" | "VISIT_ONLY";
}

export interface DayEarningsGroup {
  dateKey: string;
  totalEarningsRupees: number;
  jobsCount: number;
  bookings: JobEarningEntry[];
}

export interface MonthEarningsDetail {
  monthKey: string;
  totalEarningsRupees: number;
  totalJobs: number;
  days: DayEarningsGroup[];
}

export interface WalletData {
  balancePaise: number;
  balanceRupees: number;
  withdrawableRupees: number;
  todayCashDueRupees: number;
  totalCashDueRupees: number;
  ledger: WalletLedgerEntry[];
  todaySettlement: TodaySettlement | null;
  payoutRequests: PayoutRequest[];
  monthlySeries?: MonthlyEarningBar[];
  jobEarnings?: JobEarningEntry[];
  summary: EarningsSummary;
  companySettlementInfo: CompanySettlementInfo | null;
  hasMore?: boolean;
}
