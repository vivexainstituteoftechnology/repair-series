import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useCallback,
  useRef,
} from "react";
import {
  collection,
  query,
  where,
  onSnapshot,
} from "firebase/firestore";
import { db } from "../services/firebase";
import { PartnerApi } from "../services/apiClient";
import { useAuth } from "./AuthContext";
import { BookingDoc, BookingLifecycleStatus } from "../types/booking";
import { shouldDedupeJobAlert } from "../services/notificationService";
import { PartnerNotificationBridge } from "../hooks/usePartnerNotifications";
import {
  startActiveTravelTracking,
  stopActiveTravelTracking,
} from "../services/locationService";

interface BookingContextType {
  bookings: BookingDoc[];
  activeJobs: BookingDoc[];
  upcomingJobs: BookingDoc[];
  pausedJobs: BookingDoc[];
  incomingRequests: BookingDoc[];
  newRequests: BookingDoc[];
  completedJobs: BookingDoc[];
  cancelledJobs: BookingDoc[];
  incomingAlertBooking: BookingDoc | null;
  dismissIncomingAlert: () => void;
  triggerIncomingAlertForBooking: (bookingId: string) => void;
  isLoading: boolean;
  acceptBooking: (bookingId: string) => Promise<boolean>;
  declineBooking: (bookingId: string) => Promise<boolean>;
  updateLifecycle: (
    bookingId: string,
    lifecycleStatus: BookingLifecycleStatus,
  ) => Promise<{ ok: boolean; error?: string }>;
  sendStartOtp: (
    bookingId: string,
    coords?: { latitude: number; longitude: number },
  ) => Promise<{
    ok: boolean;
    cooldownSeconds?: number;
    expiresInMinutes?: number;
    error?: string;
  }>;
  startJobWithOtp: (
    bookingId: string,
    otp: string,
    coords?: { latitude: number; longitude: number },
    startPhotoUrl?: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  collectCashPayment: (
    bookingId: string,
    amount: number,
  ) => Promise<{ ok: boolean; error?: string }>;
  refreshBookings: () => Promise<void>;
}

const BookingContext = createContext<BookingContextType>({
  bookings: [],
  activeJobs: [],
  upcomingJobs: [],
  pausedJobs: [],
  incomingRequests: [],
  newRequests: [],
  completedJobs: [],
  cancelledJobs: [],
  incomingAlertBooking: null,
  dismissIncomingAlert: () => {},
  triggerIncomingAlertForBooking: () => {},
  isLoading: true,
  acceptBooking: async () => false,
  declineBooking: async () => false,
  updateLifecycle: async () => ({ ok: false }),
  sendStartOtp: async () => ({ ok: false }),
  startJobWithOtp: async () => ({ ok: false }),
  collectCashPayment: async () => ({ ok: false }),
  refreshBookings: async () => {},
});

function sortByRecent(a: BookingDoc, b: BookingDoc): number {
  const ta = a.updatedAt?.seconds || a.createdAt?.seconds || 0;
  const tb = b.updatedAt?.seconds || b.createdAt?.seconds || 0;
  return tb - ta;
}

export const BookingProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user, partnerDoc, isOperational } = useAuth();
  const [bookings, setBookings] = useState<BookingDoc[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [incomingAlertBooking, setIncomingAlertBooking] =
    useState<BookingDoc | null>(null);
  const knownBookingIdsRef = useRef<Set<string>>(new Set());
  const initialHydrationDoneRef = useRef(false);

  const partnerId = partnerDoc?.id || user?.uid || "";

  useEffect(() => {
    if (!partnerId || !isOperational) {
      setBookings([]);
      setIncomingAlertBooking(null);
      knownBookingIdsRef.current.clear();
      initialHydrationDoneRef.current = false;
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const bookingsRef = collection(db, "bookings");
    const q = query(bookingsRef, where("technicianId", "==", partnerId));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const docs: BookingDoc[] = [];
        snapshot.forEach((docSnap) => {
          docs.push({ id: docSnap.id, ...docSnap.data() } as BookingDoc);
        });
        docs.sort(sortByRecent);
        setBookings(docs);

        // Ring alert modal for newly arrived OFFERED/New bookings after initial load
        if (initialHydrationDoneRef.current) {
          for (const item of docs) {
            const st = String(item.status || "").toLowerCase();
            const asgn = String(item.assignmentStatus || "").toUpperCase();
            const isOffer =
              asgn === "OFFERED" ||
              ((st === "new" || st === "assigned") && asgn !== "ACCEPTED" && asgn !== "DECLINED");
            if (
              isOffer &&
              !knownBookingIdsRef.current.has(item.id) &&
              !shouldDedupeJobAlert(item.id, "firestore_offer")
            ) {
              setIncomingAlertBooking(item);
              break;
            }
          }
        } else {
          // On initial launch, surface an active unaccepted OFFERED job once
          const pendingOffer = docs.find((b) => String(b.assignmentStatus || "").toUpperCase() === "OFFERED");
          if (pendingOffer && !shouldDedupeJobAlert(pendingOffer.id, "initial_offer")) {
            setIncomingAlertBooking(pendingOffer);
          }
          initialHydrationDoneRef.current = true;
        }

        knownBookingIdsRef.current = new Set(docs.map((d) => d.id));
        setIsLoading(false);
      },
      (err) => {
        console.error("Bookings listener error:", err);
        setIsLoading(false);
      },
    );

    return () => {
      unsubscribe();
    };
  }, [partnerId, isOperational]);

  const dismissIncomingAlert = useCallback(() => {
    setIncomingAlertBooking(null);
  }, []);

  const triggerIncomingAlertForBooking = useCallback(
    (bookingId: string) => {
      const hit = bookings.find((b) => b.id === bookingId);
      if (hit) {
        setIncomingAlertBooking(hit);
      }
    },
    [bookings],
  );

  const incomingRequests = useMemo(() => {
    return bookings.filter((b) => {
      const st = String(b.status || "").toLowerCase();
      const asgn = String(b.assignmentStatus || "").toUpperCase();
      if (st === "cancelled" || st === "completed" || st === "paused") return false;
      if (asgn === "OFFERED") return true;
      return st === "new" && asgn !== "ACCEPTED" && asgn !== "DECLINED";
    });
  }, [bookings]);

  const activeJobs = useMemo(() => {
    return bookings.filter((b) => {
      const st = String(b.status || "").toLowerCase();
      const lc = String(b.lifecycleStatus || "").toUpperCase();
      if (st === "paused" || lc === "JOB_PAUSED") return false;
      if (st === "cancelled" || st === "completed") return false;
      return (
        st === "inprogress" ||
        st === "started" ||
        lc === "PARTNER_ON_THE_WAY" ||
        lc === "PARTNER_ARRIVED" ||
        lc === "JOB_STARTED" ||
        lc === "DIAGNOSIS" ||
        lc === "ADDITIONAL_APPROVAL" ||
        lc === "WORK_IN_PROGRESS" ||
        lc === "JOB_PAUSE_REQUESTED" ||
        lc === "WORK_COMPLETED" ||
        lc === "PAYMENT_PENDING"
      );
    });
  }, [bookings]);

  const pausedJobs = useMemo(() => {
    return bookings.filter((b) => {
      const st = String(b.status || "").toLowerCase();
      const lc = String(b.lifecycleStatus || "").toUpperCase();
      return st === "paused" || lc === "JOB_PAUSED";
    });
  }, [bookings]);

  const upcomingJobs = useMemo(() => {
    return bookings.filter((b) => {
      const st = String(b.status || "").toLowerCase();
      const asgn = String(b.assignmentStatus || "").toUpperCase();
      const lc = String(b.lifecycleStatus || "").toUpperCase();
      if (
        st === "inprogress" ||
        st === "paused" ||
        st === "completed" ||
        st === "cancelled" ||
        asgn === "OFFERED"
      ) {
        return false;
      }
      if (
        lc === "PARTNER_ON_THE_WAY" ||
        lc === "PARTNER_ARRIVED" ||
        lc === "JOB_STARTED" ||
        lc === "WORK_IN_PROGRESS" ||
        lc === "WORK_COMPLETED" ||
        lc === "PAYMENT_PENDING" ||
        lc === "JOB_PAUSED"
      ) {
        return false;
      }
      return st === "assigned" || asgn === "ACCEPTED";
    });
  }, [bookings]);

  const completedJobs = useMemo(() => {
    return bookings.filter((b) => {
      const st = String(b.status || "").toLowerCase();
      return st === "completed";
    });
  }, [bookings]);

  const cancelledJobs = useMemo(() => {
    return bookings.filter((b) => {
      const st = String(b.status || "").toLowerCase();
      const asgn = String(b.assignmentStatus || "").toUpperCase();
      return st === "cancelled" || asgn === "DECLINED" || asgn === "UNRESPONDED";
    });
  }, [bookings]);

  const acceptBooking = useCallback(async (bookingId: string): Promise<boolean> => {
    try {
      await PartnerApi.respondAssignment({ bookingId, action: "accept" });
      setIncomingAlertBooking((curr) => (curr?.id === bookingId ? null : curr));
      return true;
    } catch (err) {
      console.error("Failed to accept booking:", err);
      return false;
    }
  }, []);

  const declineBooking = useCallback(async (bookingId: string): Promise<boolean> => {
    try {
      await PartnerApi.respondAssignment({ bookingId, action: "decline" });
      setIncomingAlertBooking((curr) => (curr?.id === bookingId ? null : curr));
      return true;
    } catch (err) {
      console.error("Failed to decline booking:", err);
      return false;
    }
  }, []);

  const updateLifecycle = useCallback(
    async (
      bookingId: string,
      lifecycleStatus: BookingLifecycleStatus,
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!isOperational) {
        return { ok: false, error: "Account not active for booking operations." };
      }
      if (
        lifecycleStatus !== "PARTNER_ON_THE_WAY" &&
        lifecycleStatus !== "PARTNER_ARRIVED"
      ) {
        return { ok: false, error: "Unsupported lifecycle transition." };
      }
      try {
        await PartnerApi.updateBookingLifecycle(bookingId, lifecycleStatus);
        if (lifecycleStatus === "PARTNER_ON_THE_WAY") {
          void startActiveTravelTracking(bookingId);
        } else if (lifecycleStatus === "PARTNER_ARRIVED") {
          void stopActiveTravelTracking(bookingId);
        }
        return { ok: true };
      } catch (err: any) {
        console.error("Lifecycle update error:", err);
        return { ok: false, error: err?.message || "Failed to update status." };
      }
    },
    [isOperational],
  );

  useEffect(() => {
    const enRoute = bookings.find((b) => {
      const st = String(b.status || "").toLowerCase();
      const lc = String(b.lifecycleStatus || "").toUpperCase();
      return (
        st !== "completed" &&
        st !== "cancelled" &&
        st !== "inprogress" &&
        st !== "started" &&
        lc === "PARTNER_ON_THE_WAY"
      );
    });
    if (enRoute) {
      void startActiveTravelTracking(enRoute.id);
    } else {
      void stopActiveTravelTracking();
    }
    return () => {
      if (!enRoute) {
        void stopActiveTravelTracking();
      }
    };
  }, [bookings]);

  const sendStartOtp = useCallback(
    async (
      bookingId: string,
      coords?: { latitude: number; longitude: number },
    ) => {
      try {
        const res = await PartnerApi.sendStartOtp(
          bookingId,
          coords?.latitude,
          coords?.longitude,
        );
        return {
          ok: true,
          cooldownSeconds: res.cooldownSeconds,
          expiresInMinutes: res.expiresInMinutes,
        };
      } catch (err: any) {
        return {
          ok: false,
          error: err?.message || "Could not send customer verification OTP.",
        };
      }
    },
    [],
  );

  const startJobWithOtp = useCallback(
    async (
      bookingId: string,
      otp: string,
      coords?: { latitude: number; longitude: number },
      startPhotoUrl?: string,
    ): Promise<{ ok: boolean; error?: string }> => {
      const cleanOtp = otp.replace(/\D/g, "").slice(0, 4);
      if (cleanOtp.length !== 4) {
        return { ok: false, error: "Enter the 4-digit customer OTP." };
      }
      try {
        await PartnerApi.startJob({
          bookingId,
          otp: cleanOtp,
          partnerLat: coords?.latitude,
          partnerLng: coords?.longitude,
          startPhotoUrl,
        });
        return { ok: true };
      } catch (err: any) {
        return {
          ok: false,
          error: err?.message || "Could not verify OTP with server.",
        };
      }
    },
    [],
  );

  const collectCashPayment = useCallback(
    async (bookingId: string, amount: number): Promise<{ ok: boolean; error?: string }> => {
      try {
        await PartnerApi.collectCash({
          bookingId,
          amount,
          collectedAmount: amount,
          idempotencyKey: `cash:${bookingId}:${Math.round(amount * 100)}`,
        });
        return { ok: true };
      } catch (err: any) {
        return {
          ok: false,
          error: err?.message || "Could not record cash collection on server.",
        };
      }
    },
    [],
  );

  const refreshBookings = useCallback(async () => {
    await new Promise((r) => setTimeout(r, 250));
  }, []);

  return (
    <BookingContext.Provider
      value={{
        bookings,
        activeJobs,
        upcomingJobs,
        pausedJobs,
        incomingRequests,
        newRequests: incomingRequests,
        completedJobs,
        cancelledJobs,
        incomingAlertBooking,
        dismissIncomingAlert,
        triggerIncomingAlertForBooking,
        isLoading,
        acceptBooking,
        declineBooking,
        updateLifecycle,
        sendStartOtp,
        startJobWithOtp,
        collectCashPayment,
        refreshBookings,
      }}
    >
      <PartnerNotificationBridge />
      {children}
    </BookingContext.Provider>
  );
};

export const useBookings = () => useContext(BookingContext);
