import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../services/firebase";
import { PartnerApi } from "../services/apiClient";
import { useAuth } from "./AuthContext";
import {
  WalletData,
  WalletLedgerEntry,
  TodaySettlement,
  PayoutRequest,
  MonthlyEarningBar,
  JobEarningEntry,
  EarningsSummary,
} from "../types/wallet";

const EMPTY_SUMMARY: EarningsSummary = {
  todayEarningsRupees: 0,
  thisWeekEarningsRupees: 0,
  thisMonthEarningsRupees: 0,
  lifetimeEarningsRupees: 0,
  mainServiceEarningsRupees: 0,
  sparePartsEarningsRupees: 0,
  commissionDeductedRupees: 0,
  completedJobsCount: 0,
  cashCollectedCount: 0,
  onlinePaidCount: 0,
};

const EMPTY_WALLET: WalletData = {
  balancePaise: 0,
  balanceRupees: 0,
  withdrawableRupees: 0,
  todayCashDueRupees: 0,
  totalCashDueRupees: 0,
  ledger: [],
  todaySettlement: null,
  payoutRequests: [],
  summary: EMPTY_SUMMARY,
  companySettlementInfo: null,
  hasMore: false,
};

interface WalletContextType {
  wallet: WalletData;
  isLoading: boolean;
  todayEarnings: number;
  thisWeekEarnings: number;
  thisMonthEarnings: number;
  lifetimeEarnings: number;
  hasMoreLedger: boolean;
  loadMoreLedger: () => Promise<void>;
  requestPayout: (amountRupees: number) => Promise<{ success: boolean; error?: string }>;
  submitSettlementProof: (params: {
    amountPaise: number;
    paymentReference: string;
    proofUrl?: string;
    settlementDate?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  refreshWallet: () => Promise<void>;
}

const WalletContext = createContext<WalletContextType>({
  wallet: EMPTY_WALLET,
  isLoading: true,
  todayEarnings: 0,
  thisWeekEarnings: 0,
  thisMonthEarnings: 0,
  lifetimeEarnings: 0,
  hasMoreLedger: false,
  loadMoreLedger: async () => {},
  requestPayout: async () => ({ success: false }),
  submitSettlementProof: async () => ({ success: false }),
  refreshWallet: async () => {},
});

export const WalletProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user, partnerDoc, isOperational } = useAuth();
  const [wallet, setWallet] = useState<WalletData>(EMPTY_WALLET);
  const [isLoading, setIsLoading] = useState(true);
  const [ledgerLimit, setLedgerLimit] = useState(25);

  const partnerId = partnerDoc?.id || user?.uid || "";

  const fetchWalletFromApi = useCallback(
    async (overrideLimit?: number) => {
      if (!partnerId || !isOperational) {
        setWallet(EMPTY_WALLET);
        setIsLoading(false);
        return;
      }

      try {
        const res = await PartnerApi.getWallet(overrideLimit ?? ledgerLimit);
        if (res && typeof res.wallet?.balancePaise === "number") {
          const bPaise = Number(res.wallet.balancePaise || 0);
          const todaySettle = (res.todaySettlement || null) as TodaySettlement | null;
          const todayDuePaise = Number(
            todaySettle?.amountOutstandingPaise ?? todaySettle?.netRemittanceDuePaise ?? 0,
          );
          const totalDuePaise = Number(res.totalCashDuePaise ?? todayDuePaise);
          setWallet({
            balancePaise: bPaise,
            balanceRupees: bPaise / 100,
            withdrawableRupees: Number(res.wallet.withdrawableRupees ?? Math.max(0, bPaise / 100)),
            todayCashDueRupees: todayDuePaise / 100,
            totalCashDueRupees: totalDuePaise / 100,
            ledger: (Array.isArray(res.ledger) ? res.ledger : []) as WalletLedgerEntry[],
            todaySettlement: todaySettle,
            payoutRequests: (Array.isArray(res.payoutRequests)
              ? res.payoutRequests
              : []) as PayoutRequest[],
            monthlySeries: (Array.isArray(res.monthlySeries)
              ? res.monthlySeries
              : undefined) as MonthlyEarningBar[] | undefined,
            jobEarnings: (Array.isArray(res.jobEarnings)
              ? res.jobEarnings
              : undefined) as JobEarningEntry[] | undefined,
            summary: { ...EMPTY_SUMMARY, ...(res.summary || {}) },
            companySettlementInfo: res.companySettlementInfo || null,
            hasMore: Boolean(res.hasMore),
          });
        }
      } catch (err) {
        console.warn("Wallet API lookup notice:", err);
      } finally {
        setIsLoading(false);
      }
    },
    [partnerId, isOperational, ledgerLimit],
  );

  // Sync wallet document balance live & fetch full summary on mount/changes
  useEffect(() => {
    if (!partnerId || !isOperational) {
      setWallet(EMPTY_WALLET);
      setIsLoading(false);
      return;
    }

    void fetchWalletFromApi();

    const walletRef = doc(db, "partnerWallets", partnerId);
    const unsub = onSnapshot(walletRef, (snap) => {
      if (snap.exists()) {
        const bPaise = Number(snap.data().balancePaise || 0);
        setWallet((prev) => ({
          ...prev,
          balancePaise: bPaise,
          balanceRupees: bPaise / 100,
        }));
      }
    });

    return () => unsub();
  }, [partnerId, isOperational, fetchWalletFromApi]);

  const loadMoreLedger = useCallback(async () => {
    const next = Math.min(100, ledgerLimit + 25);
    setLedgerLimit(next);
    await fetchWalletFromApi(next);
  }, [ledgerLimit, fetchWalletFromApi]);

  const requestPayout = async (
    amountRupees: number,
  ): Promise<{ success: boolean; error?: string }> => {
    if (!partnerId || !isOperational) {
      return { success: false, error: "Partner account must be active to request payouts." };
    }
    try {
      await PartnerApi.requestPayout({ amountRupees });
      await fetchWalletFromApi();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Payout request failed." };
    }
  };

  const submitSettlementProof = async (params: {
    amountPaise: number;
    paymentReference: string;
    proofUrl?: string;
    settlementDate?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    try {
      await PartnerApi.submitSettlement({
        amountPaise: params.amountPaise,
        paymentReference: params.paymentReference,
        proofUrl: params.proofUrl,
        settlementDate: params.settlementDate,
      });
      await fetchWalletFromApi();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to submit remittance." };
    }
  };

  return (
    <WalletContext.Provider
      value={{
        wallet,
        isLoading,
        todayEarnings: wallet.summary.todayEarningsRupees,
        thisWeekEarnings: wallet.summary.thisWeekEarningsRupees,
        thisMonthEarnings: wallet.summary.thisMonthEarningsRupees,
        lifetimeEarnings: wallet.summary.lifetimeEarningsRupees,
        hasMoreLedger: Boolean(wallet.hasMore),
        loadMoreLedger,
        requestPayout,
        submitSettlementProof,
        refreshWallet: () => fetchWalletFromApi(),
      }}
    >
      {children}
    </WalletContext.Provider>
  );
};

export const useWallet = () => useContext(WalletContext);
