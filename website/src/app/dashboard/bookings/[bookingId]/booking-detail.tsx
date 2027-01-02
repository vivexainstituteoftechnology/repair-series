"use client";

import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { RemoteImage as Image } from "@/components/remote-image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  FileDown,
  HelpCircle,
  Loader2,
  Lock,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Star,
  User,
  X,
} from "lucide-react";
import { ReviewModal } from "@/components/reviews/review-modal";
import { StarRatingDisplay } from "@/components/reviews/star-rating";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import {
  formatCustomerCallLockedMessage,
  useServerCallGate,
} from "@/hooks/use-server-call-gate";
import { useRegisterOverlay } from "@/lib/navigation/overlay-stack";
import { formatAddressForDisplay } from "@/lib/booking/address";
import { reverseGeocode } from "@/lib/geocode";
import { isReadableLocationLabel } from "@/lib/location/user-location";
import { getCustomerTotal } from "@/lib/booking/finance";
import { BookingExtrasApproval } from "@/components/booking-extras-approval";
import { BookingPauseApproval } from "@/components/booking-pause-approval";
import { BookingStartFallbackApproval } from "@/components/booking-start-fallback-approval";
import { BookingPaymentRequestBanner } from "@/components/booking-payment-request";
import { launchRazorpayCustomerCheckout } from "@/lib/payments/client-checkout";
import { cancelBookingByUser } from "@/lib/booking/allocation";
import { triggerBackgroundAssignmentQueue } from "@/lib/booking/assign-api";
import {
  bookingPaidAmount,
  evaluateCancellation,
  isBookingOnlinePaid,
  slotStartMsFromBooking,
} from "@/lib/booking/cancellationPolicy";
import { downloadOwnInvoicePdf } from "@/lib/invoice/download-client";
import {
  getCustomerFourStepTimeline,
  getEffectiveBookingStatusColor,
  getEffectiveBookingStatusLabel,
  normalizeLifecycleStatus,
  normalizeStatus,
} from "@/lib/booking/status";
import type { BookingDoc, TechnicianDoc } from "@/lib/booking/types";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";
import { getDb } from "@/lib/firebase/firestore";
import { canClaimRevisit, getRevisitRemaining } from "@/lib/booking/revisit";
import { getBookPath } from "@/lib/catalog/slug";
import { BookingReschedulePanel } from "@/components/booking-reschedule";
import { LivePartnerTracking } from "@/components/live-partner-tracking";
import { BookingChatLauncher } from "@/components/chat/booking-chat-launcher";

const CANCEL_REASONS = [
  "Plan changed",
  "Need a different date or time",
  "Booked by mistake",
  "Partner assignment taking too long",
  "Other",
] as const;

function formatIstDateTime(val: Date): string {
  try {
    return val.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return val.toLocaleString();
  }
}

export function BookingDetail({ bookingId }: { bookingId: string }) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const db = useMemo(() => getDb(), []);
  const searchParams = useSearchParams();

  const resolvedBookingId = useMemo(() => {
    if (bookingId === "active") {
      const fromQuery = String(searchParams?.get("id") || "").trim();
      if (fromQuery) return fromQuery;
    }
    return bookingId;
  }, [bookingId, searchParams]);

  const [bookingSnap, setBookingSnap] = useState<{
    key: string;
    booking: BookingDoc | null;
    error: string | null;
  } | null>(null);
  const [techRecord, setTechRecord] = useState<{
    techId: string;
    data: TechnicianDoc | null;
  } | null>(null);
  const [serviceMetaRecord, setServiceMetaRecord] = useState<{
    serviceId: string;
    revisitPolicy: Record<string, unknown> | null;
    imageUrl: string | null;
    durationMinutes: number;
  } | null>(null);
  const [googleReviewUrl, setGoogleReviewUrl] = useState("");
  const [privateOtpRecord, setPrivateOtpRecord] = useState<{
    bookingId: string;
    otp: string;
    expiresAtMs: number | null;
  } | null>(null);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState<string>(CANCEL_REASONS[0]);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const [payOnlineBusy, setPayOnlineBusy] = useState(false);
  const [payOnlineError, setPayOnlineError] = useState<string | null>(null);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const autoPayTriggeredRef = useRef<string | null>(null);

  useRegisterOverlay(cancelModalOpen, () => {
    if (!cancelling) setCancelModalOpen(false);
  });

  useEffect(() => {
    if (!cancelModalOpen || typeof document === "undefined") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [cancelModalOpen]);

  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(doc(db, "settings", "general"), (snap) => {
      const url = snap.exists() ? String(snap.data()?.googleReviewUrl ?? "").trim() : "";
      setGoogleReviewUrl(url);
    });
    return () => unsub();
  }, [db]);

  useEffect(() => {
    if (authLoading || !db || !user || !resolvedBookingId || resolvedBookingId === "active") {
      return;
    }

    const listenerKey = `${user.uid}:${resolvedBookingId}`;
    const unsub = onSnapshot(
      doc(db, "bookings", resolvedBookingId),
      (snap) => {
        if (!snap.exists()) {
          setBookingSnap({ key: listenerKey, booking: null, error: "Booking not found" });
          return;
        }
        const data = { id: snap.id, ...(snap.data() as Record<string, unknown>) } as BookingDoc;
        const ownerId = data.customerId ?? data.userId;
        if (ownerId && ownerId !== user.uid) {
          setBookingSnap({
            key: listenerKey,
            booking: null,
            error: "You do not have access to this booking.",
          });
        } else {
          setBookingSnap({ key: listenerKey, booking: data, error: null });
        }
      },
      (e) => {
        setBookingSnap({ key: listenerKey, booking: null, error: e.message });
      },
    );

    return () => unsub();
  }, [authLoading, resolvedBookingId, db, user]);

  const currentKey = user && resolvedBookingId ? `${user.uid}:${resolvedBookingId}` : "";
  const booking = bookingSnap?.key === currentKey ? bookingSnap.booking : null;

  // Subscribe live to customer-only private/startOtp (with authenticated Admin SDK API fallback)
  const fetchStartOtpFromApi = useCallback(async () => {
    if (!user || !resolvedBookingId || resolvedBookingId === "active") return;
    try {
      const token = await user.getIdToken();
      const res = await fetch(
        `/api/bookings/start-otp?bookingId=${encodeURIComponent(resolvedBookingId)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        },
      );
      if (!res.ok) return;
      const data = (await res.json()) as { otp?: string; otpExpiresAt?: string | null };
      const rawOtp = String(data.otp ?? "").replace(/\D/g, "");
      const parsedExp =
        typeof data.otpExpiresAt === "string" ? Date.parse(data.otpExpiresAt) : NaN;
      setPrivateOtpRecord({
        bookingId: resolvedBookingId,
        otp: rawOtp,
        expiresAtMs: Number.isFinite(parsedExp) ? parsedExp : null,
      });
    } catch {
      /* keep existing state */
    }
  }, [user, resolvedBookingId]);

  useEffect(() => {
    if (authLoading || !db || !user || !resolvedBookingId || resolvedBookingId === "active") {
      return;
    }
    const unsub = onSnapshot(
      doc(db, "bookings", resolvedBookingId, "private", "startOtp"),
      (snap) => {
        if (!snap.exists()) {
          void fetchStartOtpFromApi();
          return;
        }
        const d = (snap.data() || {}) as Record<string, unknown>;
        const rawOtp = String(d.otp ?? "").replace(/\D/g, "");
        const expRaw = d.otpExpiresAt;
        let expiresAtMs: number | null = null;
        if (typeof expRaw === "number" && Number.isFinite(expRaw)) {
          expiresAtMs = expRaw;
        } else if (typeof (expRaw as { toDate?: () => Date })?.toDate === "function") {
          expiresAtMs = (expRaw as { toDate: () => Date }).toDate().getTime();
        } else if (typeof expRaw === "string") {
          const parsed = Date.parse(expRaw);
          expiresAtMs = Number.isNaN(parsed) ? null : parsed;
        }
        setPrivateOtpRecord({ bookingId: resolvedBookingId, otp: rawOtp, expiresAtMs });
      },
      () => {
        // Firestore rule denied or offline — fall back to authenticated server endpoint
        void fetchStartOtpFromApi();
      },
    );
    return () => unsub();
  }, [authLoading, db, user, resolvedBookingId, fetchStartOtpFromApi]);

  // Trigger API fallback whenever booking marks otpActive/otpHash but client listener hasn't received OTP yet
  const bookingOtpActive = Boolean(
    booking &&
      ((booking as unknown as Record<string, unknown>).otpActive === true ||
        (booking as unknown as Record<string, unknown>).otpHash),
  );
  const bookingOtpLastSent = String(
    (booking as unknown as Record<string, unknown> | null)?.otpLastSentAt ?? "",
  );
  useEffect(() => {
    if (!bookingOtpActive || !user || !resolvedBookingId) return;
    if (
      privateOtpRecord?.bookingId === resolvedBookingId &&
      privateOtpRecord.otp.length === 4 &&
      (!privateOtpRecord.expiresAtMs || privateOtpRecord.expiresAtMs > Date.now())
    ) {
      return;
    }
    void fetchStartOtpFromApi();
  }, [
    bookingOtpActive,
    bookingOtpLastSent,
    user,
    resolvedBookingId,
    privateOtpRecord,
    fetchStartOtpFromApi,
  ]);
  const callGate = useServerCallGate(booking);
  const [callLockedNotice, setCallLockedNotice] = useState<string | null>(null);
  const [resolvedBookingAddress, setResolvedBookingAddress] = useState<string | null>(null);

  const rawFormattedAddress = booking ? formatAddressForDisplay(booking.address) : "";
  const rawAddrObj = (booking?.address || {}) as Record<string, unknown>;
  const rawAddrLat = Number(rawAddrObj.lat ?? booking?.latitude);
  const rawAddrLng = Number(rawAddrObj.lng ?? booking?.longitude);

  useEffect(() => {
    if (!booking) return;
    if (isReadableLocationLabel(rawFormattedAddress)) return;
    if (!Number.isFinite(rawAddrLat) || !Number.isFinite(rawAddrLng)) return;
    if (rawAddrLat === 0 && rawAddrLng === 0) return;

    let cancelled = false;
    void reverseGeocode(rawAddrLat, rawAddrLng)
      .then((res) => {
        if (cancelled) return;
        const readable =
          (isReadableLocationLabel(res.fullAddress) ? res.fullAddress : "") ||
          [res.area, res.city].filter(Boolean).join(", ");
        if (readable) {
          setResolvedBookingAddress(readable);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [booking, rawFormattedAddress, rawAddrLat, rawAddrLng]);
  const error =
    !authLoading && !db
      ? "Firebase is not configured."
      : !authLoading && (!resolvedBookingId || resolvedBookingId === "active")
        ? "Booking reference is missing."
        : bookingSnap?.key === currentKey
          ? bookingSnap.error
          : null;
  const loading =
    authLoading ||
    (Boolean(db && user && resolvedBookingId && resolvedBookingId !== "active") &&
      bookingSnap?.key !== currentKey);

  const handlePayOnline = useCallback(async () => {
    if (!booking) return;
    setPayOnlineBusy(true);
    setPayOnlineError(null);
    try {
      await launchRazorpayCustomerCheckout({
        bookingId: String(booking.id),
        onSuccess: () => {
          setPayOnlineBusy(false);
        },
        onError: (err) => {
          setPayOnlineError(err.message || "Payment failed");
          setPayOnlineBusy(false);
        },
        onDismiss: () => {
          setPayOnlineError("Payment was cancelled. Tap Retry Payment to complete it.");
          setPayOnlineBusy(false);
        },
      });
    } catch (e) {
      setPayOnlineError(e instanceof Error ? e.message : "Payment initialization failed");
      setPayOnlineBusy(false);
    }
  }, [booking]);

  useEffect(() => {
    if (typeof window === "undefined" || !booking) return;
    const urlParams = new URLSearchParams(window.location.search);
    if (
      urlParams.get("pay") === "razorpay" &&
      !isBookingOnlinePaid(booking as unknown as Record<string, unknown>) &&
      normalizeStatus(booking.status) !== "cancelled" &&
      normalizeStatus(booking.status) !== "canceled" &&
      autoPayTriggeredRef.current !== booking.id
    ) {
      autoPayTriggeredRef.current = booking.id;
      void handlePayOnline();
    }
  }, [booking, handlePayOnline]);

  useEffect(() => {
    if (!db || !booking?.technicianId) {
      return;
    }
    const techId = booking.technicianId;
    const unsub = onSnapshot(
      doc(db, "technicianPublicProfiles", techId),
      (snap) => {
        if (snap.exists()) {
          setTechRecord({ techId, data: { id: snap.id, ...(snap.data() as object) } });
        } else {
          setTechRecord({ techId, data: null });
        }
      },
      () => {
        setTechRecord({ techId, data: null });
      },
    );
    return () => unsub();
  }, [db, booking?.technicianId]);

  useEffect(() => {
    if (!booking?.id) return;
    const st = normalizeStatus(booking.status);
    const isPendingTech =
      !booking.technicianId && st !== "completed" && st !== "cancelled" && st !== "canceled";
    if (isPendingTech) {
      const timer = setTimeout(() => {
        void triggerBackgroundAssignmentQueue(booking.id);
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, [booking?.id, booking?.technicianId, booking?.status]);

  const embeddedPolicyEnabled =
    (booking as { revisitPolicy?: { enabled?: boolean } } | null)?.revisitPolicy?.enabled === true;
  const embeddedServiceImage = String(
    (booking as { variationImage?: string; serviceImage?: string; image?: string } | null)
      ?.variationImage ||
      (booking as { serviceImage?: string; image?: string } | null)?.serviceImage ||
      (booking as { image?: string } | null)?.image ||
      "",
  ).trim();
  const embeddedDuration =
    Number((booking as { durationMinutes?: number; duration?: number } | null)?.durationMinutes || 0) ||
    Number((booking as { duration?: number } | null)?.duration || 0) ||
    0;

  useEffect(() => {
    if (!db || !booking?.serviceId) return;
    if (embeddedPolicyEnabled && embeddedServiceImage && embeddedDuration > 0) return;
    const serviceId = String(booking.serviceId);
    let cancelled = false;
    void getDoc(doc(db, "services", serviceId))
      .then((snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          setServiceMetaRecord({ serviceId, revisitPolicy: null, imageUrl: null, durationMinutes: 0 });
          return;
        }
        const data = snap.data() as {
          revisitPolicy?: Record<string, unknown>;
          image?: string;
          imageUrl?: string;
          homeImage?: string;
          durationMinutes?: number;
          duration?: number;
        };
        setServiceMetaRecord({
          serviceId,
          revisitPolicy: data.revisitPolicy || null,
          imageUrl: String(data.imageUrl || data.image || data.homeImage || "").trim() || null,
          durationMinutes: Number(data.durationMinutes || data.duration || 0) || 0,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setServiceMetaRecord({ serviceId, revisitPolicy: null, imageUrl: null, durationMinutes: 0 });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [db, booking?.serviceId, embeddedPolicyEnabled, embeddedServiceImage, embeddedDuration]);

  const technician =
    booking?.technicianId && techRecord?.techId === booking.technicianId ? techRecord.data : null;
  const serviceMeta =
    booking?.serviceId && serviceMetaRecord?.serviceId === String(booking.serviceId)
      ? serviceMetaRecord
      : null;

  const copyBookingCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      /* ignore */
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="h-6 w-40 rounded-lg" />
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4">
          <div className="flex gap-3.5">
            <Skeleton className="size-18 rounded-2xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-48 rounded-md" />
              <Skeleton className="h-4 w-32 rounded-md" />
            </div>
          </div>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3">
          <Skeleton className="h-4 w-36 rounded" />
          <SkeletonText lines={3} />
        </div>
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="rounded-2xl border bg-white p-8 text-center shadow-xs">
        <p className="font-semibold text-[#0a0f1c]">{error ?? "Booking not found"}</p>
        <Link
          href="/dashboard/bookings"
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#C86A37] underline"
        >
          <ArrowLeft className="size-4" /> Back to My Bookings
        </Link>
      </div>
    );
  }

  const bookingRecord = booking as unknown as Record<string, unknown>;
  const fourStep = getCustomerFourStepTimeline(booking);
  const timeline = fourStep.steps;
  const total = getCustomerTotal(booking);
  const serviceCharge =
    Number(booking.serviceSubtotal ?? booking.serviceAmount ?? bookingRecord.servicePrice ?? booking.amount) || 0;
  const visitingCharge = Number(booking.visitingCharge) || 0;
  const convenienceFee =
    Number(
      booking.convenienceFee ??
        booking.customerConvenienceFee ??
        bookingRecord.customerPlatformFee ??
        bookingRecord.quotedConvenienceFee,
    ) || 0;
  const addedServicesAmount = Number(bookingRecord.addedServicesAmount || 0) || 0;
  const sparePartValue = Number(bookingRecord.sparePartValue || 0) || 0;
  const discountAmount = Number(bookingRecord.discountAmount ?? bookingRecord.couponDiscount ?? 0) || 0;
  const gstAmount = Number(booking.gstAmount ?? booking.gst ?? 0) || 0;

  const statusNorm = normalizeStatus(booking.status);
  const lc = normalizeLifecycleStatus(booking);
  const isCompleted = statusNorm === "completed" || lc === "COMPLETED";
  const isVisitOnly = statusNorm === "visitonly" || lc === "VISIT_ONLY";
  const isCancelled = statusNorm === "cancelled" || statusNorm === "canceled" || lc === "CANCELLED";
  const isTerminal = isCompleted || isVisitOnly || isCancelled;
  const hasStarted =
    Boolean(bookingRecord.jobStartedAt) ||
    statusNorm === "inprogress" ||
    statusNorm === "started" ||
    lc === "JOB_STARTED" ||
    lc === "WORK_IN_PROGRESS";

  const isPaidOnline = isBookingOnlinePaid(bookingRecord);
  const paymentStatusStr = String(
    booking.paymentStatus || (bookingRecord.payment as { status?: string } | undefined)?.status || "",
  ).toUpperCase();

  const serviceThumb = embeddedServiceImage || serviceMeta?.imageUrl || "";
  const durationMinutes = embeddedDuration || serviceMeta?.durationMinutes || 0;
  const displayCode = String(booking.bookingCode || booking.id.slice(-8).toUpperCase());
  const serviceTitle = String(booking.serviceName || bookingRecord.serviceTitle || "Service").trim();
  const variationTitle = String(booking.variationName || bookingRecord.variationTitle || "").trim();

  const hasInvoice = Boolean(
    String(booking.invoicePdfUrl || "").trim() || String(booking.invoiceNumber || "").trim(),
  );

  const cancelEval = evaluateCancellation({
    slotStartMs: slotStartMsFromBooking(bookingRecord),
    paidAmount: bookingPaidAmount(bookingRecord),
    alreadyPaid: isPaidOnline,
  });
  const canCancel =
    ["New", "Assigned", "pending"].includes(String(booking.status ?? "").trim()) &&
    !hasStarted &&
    cancelEval.allowed;

  const legacyOtpRaw = String(
    bookingRecord.otp ?? bookingRecord.startOtp ?? bookingRecord.otpCode ?? "",
  ).replace(/\D/g, "");
  const privateOtpValid =
    privateOtpRecord?.bookingId === booking.id &&
    privateOtpRecord.otp.length === 4 &&
    (!privateOtpRecord.expiresAtMs || privateOtpRecord.expiresAtMs > Date.now());
  const displayOtp = privateOtpValid
    ? privateOtpRecord!.otp
    : legacyOtpRaw.length === 4
      ? legacyOtpRaw
      : "";
  const showOtp = !isTerminal && !hasStarted && displayOtp.length === 4;

  const effectivePolicy =
    (bookingRecord.revisitPolicy as Record<string, unknown> | undefined) ||
    serviceMeta?.revisitPolicy ||
    undefined;
  const canClaimFreeRevisit = canClaimRevisit(bookingRecord, effectivePolicy);
  const revisitLeft = getRevisitRemaining(bookingRecord, effectivePolicy);

  const addrObj = (booking.address || {}) as Record<string, unknown>;
  const addrLat = Number(addrObj.lat ?? booking.latitude);
  const addrLng = Number(addrObj.lng ?? booking.longitude);
  const hasAddressCoords =
    Number.isFinite(addrLat) &&
    Number.isFinite(addrLng) &&
    !(addrLat === 0 && addrLng === 0);

  const partnerAssigned = Boolean(booking.technicianId || technician);
  const partnerName = String(technician?.name || bookingRecord.technicianName || "Service Partner");
  const partnerPhoto = String(technician?.profilePhotoUrl || "").trim();
  const partnerRating =
    typeof technician?.rating === "number" && technician.rating > 0
      ? technician.rating.toFixed(1)
      : null;

  const onConfirmCancel = async () => {
    if (!db || !user || cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await cancelBookingByUser(db, booking.id, user.uid, cancelReason);
      setCancelModalOpen(false);
    } catch (e) {
      setCancelError(e instanceof Error ? e.message : "Could not cancel booking.");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-4 pb-24 sm:space-y-5">
      {/* Desktop-only heading (mobile uses the single top MobileAppHeader) */}
      <div className="hidden items-center gap-3 md:flex">
        <button
          type="button"
          onClick={() => {
            if (typeof window !== "undefined" && window.history.length > 1) {
              router.back();
            } else {
              router.push("/dashboard/bookings");
            }
          }}
          aria-label="Go back"
          className="flex size-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-2xs transition active:scale-95 hover:bg-slate-50"
        >
          <ArrowLeft className="size-4.5" />
        </button>
        <h1 className="text-xl font-extrabold tracking-tight text-[#0a0f1c]">
          Booking Details
        </h1>
      </div>

      {/* 1. SERVICE DETAIL SECTION */}
      <section className="space-y-3">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-xs sm:p-5">
          <div className="flex items-start gap-3.5">
            <div className="relative aspect-square w-20 shrink-0 overflow-hidden rounded-2xl border border-slate-100 bg-slate-50">
              {serviceThumb ? (
                <Image
                  src={serviceThumb}
                  alt={serviceTitle}
                  fill
                  sizes="80px"
                  className="object-cover"
                />
              ) : (
                <div className="flex size-full items-center justify-center text-[#C86A37]">
                  <Sparkles className="size-7" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold leading-snug text-[#0a0f1c] sm:text-lg">
                    {serviceTitle}
                  </h2>
                  {variationTitle ? (
                    <p className="mt-0.5 text-xs font-semibold text-[#C86A37] sm:text-sm">
                      {variationTitle}
                    </p>
                  ) : null}
                </div>
                <span
                  className={[
                    "shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap",
                    getEffectiveBookingStatusColor(booking),
                  ].join(" ")}
                >
                  {getEffectiveBookingStatusLabel(booking)}
                </span>
              </div>

              {durationMinutes > 0 ? (
                <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                  <Clock className="size-3.5 text-[#C86A37]" />
                  <span>{durationMinutes} mins</span>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Active Interactive Approval & Payment Banners */}
        {showOtp ? (
          <div className="rounded-xl border border-[#F1DFD2] bg-[#FFF8F3] p-4 shadow-xs sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#0a0f1c] sm:text-base">
                  Start Service OTP
                </h3>
                <p className="mt-0.5 text-xs text-[#64748b]">
                  Share this OTP with your Repair Series partner to verify.
                </p>
              </div>
              <div className="rounded-xl border border-[#C86A37]/40 bg-white px-4 py-2 font-mono text-2xl font-black tracking-[0.28em] text-[#C86A37]">
                {displayOtp}
              </div>
            </div>
          </div>
        ) : null}

        {user ? <BookingPaymentRequestBanner booking={booking} customerId={user.uid} /> : null}
        {user ? (
          <>
            <BookingStartFallbackApproval
              bookingId={booking.id}
              startFallbackRequest={
                bookingRecord.startFallbackRequest as
                  | { id?: string; status?: string; requestedAt?: string; expiresAt?: string }
                  | undefined
              }
            />
            <BookingPauseApproval
              bookingId={booking.id}
              pauseRequest={booking.pauseRequest as Record<string, unknown> | undefined}
            />
            <BookingExtrasApproval
              bookingId={booking.id}
              customerId={user.uid}
              request={booking.extrasApprovalRequest as Record<string, unknown> | undefined}
            />
          </>
        ) : null}
      </section>

      {/* 2. BOOKING DETAIL SECTION */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#C86A37]">
          Booking Detail
        </h2>
        <div className="mt-4 space-y-4">
          {/* Date & Time Slot */}
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF7ED] text-[#C86A37]">
              <Calendar className="size-4.5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-500">Date &amp; Time Slot</div>
              <div className="mt-0.5 text-sm font-bold text-[#0a0f1c]">
                {booking.bookingDate ?? booking.scheduledSlotDate ?? booking.date ?? "—"} ·{" "}
                {booking.slot ?? booking.scheduledSlotLabel ?? booking.time ?? "—"}
              </div>
            </div>
          </div>

          {/* Service Address */}
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF7ED] text-[#C86A37]">
              <MapPin className="size-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-500">Service Address</span>
                {addrObj.type ? (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                    {String(addrObj.type)}
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 text-sm font-medium leading-relaxed text-[#0a0f1c]">
                {isReadableLocationLabel(rawFormattedAddress)
                  ? rawFormattedAddress
                  : resolvedBookingAddress || rawFormattedAddress}
              </p>
              {hasAddressCoords ? (
                <a
                  href={`https://www.google.com/maps?q=${addrLat},${addrLng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-[#C86A37] hover:underline"
                >
                  <ExternalLink className="size-3.5" /> View pin on Google Maps
                </a>
              ) : null}
            </div>
          </div>

          {/* Booking ID with one-tap copy */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-500">Booking ID</div>
              <div className="truncate font-mono text-sm font-extrabold text-[#0a0f1c]">
                {displayCode}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void copyBookingCode(displayCode)}
              aria-label="Copy Booking ID"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-2xs transition active:scale-95 hover:bg-slate-50"
            >
              {copiedCode ? (
                <>
                  <Check className="size-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="size-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* 3. BOOKING STATUS TIMELINE (4 STEPS) + REFUND TIMELINE + LIVE TRACKING */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-[#0a0f1c]">Booking Status</h2>
          {isCancelled ? (
            <span className="rounded-full bg-red-100 px-3 py-0.5 text-xs font-bold text-red-700">
              Cancelled
            </span>
          ) : isVisitOnly ? (
            <span className="rounded-full bg-amber-100 px-3 py-0.5 text-xs font-bold text-amber-800">
              Visit Only
            </span>
          ) : null}
        </div>

        {!isCancelled ? (
          <div className="mt-5 flex items-start justify-between gap-1 sm:gap-2">
            {timeline.map((step, idx) => (
              <div key={step.key} className="flex flex-1 items-start last:flex-none">
                <div className="flex min-w-[60px] flex-col items-center text-center sm:min-w-[84px]">
                  <span
                    className={[
                      "flex size-7 items-center justify-center rounded-full text-xs font-bold transition-colors",
                      step.done
                        ? "bg-[#C86A37] text-white"
                        : "border border-slate-200 bg-slate-50 text-slate-400",
                      step.active ? "ring-4 ring-[#C86A37]/20" : "",
                    ].join(" ")}
                  >
                    {step.done ? <Check className="size-3.5 stroke-[3]" /> : idx + 1}
                  </span>
                  <div
                    className={[
                      "mt-2 text-[11px] font-bold leading-tight sm:text-xs",
                      step.done || step.active ? "text-[#0a0f1c]" : "text-slate-400",
                    ].join(" ")}
                  >
                    {step.label}
                  </div>
                  {step.at ? (
                    <div className="mt-0.5 text-[10px] leading-tight text-[#64748b]">
                      {formatIstDateTime(step.at)}
                    </div>
                  ) : null}
                </div>
                {idx < timeline.length - 1 ? (
                  <div
                    className={[
                      "mx-1 mt-3.5 h-0.5 flex-1 rounded-full",
                      timeline[idx + 1]?.done ? "bg-[#C86A37]" : "bg-slate-200",
                    ].join(" ")}
                  />
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-[#64748b]">
            This booking has been cancelled.
            {(() => {
              const cReason = String(bookingRecord.cancellationReason || "").trim();
              return cReason ? ` Reason: ${cReason}` : "";
            })()}
          </p>
        )}

        {!partnerAssigned && !isTerminal ? (
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-amber-200/80 bg-amber-50/70 p-4">
            <Sparkles className="mt-0.5 size-5 shrink-0 text-[#C86A37]" />
            <div>
              <div className="text-sm font-bold text-[#0a0f1c]">
                Finding Your Nearest Service Partner
              </div>
              <p className="mt-0.5 text-xs text-[#64748b]">
                Your booking is confirmed. We are matching you with an available partner near your area.
              </p>
            </div>
          </div>
        ) : null}
      </section>

      {/* DEDICATED REFUND TIMELINE (ONLY FOR CANCELLED ONLINE-PAID BOOKINGS) */}
      {(() => {
        if (!isCancelled) return null;
        const rStatus = String(bookingRecord.refundStatus || "").toUpperCase();
        const payObj = (bookingRecord.payment as Record<string, unknown> | undefined) || {};
        const hasRzp = Boolean(
          String(payObj.razorpayPaymentId || bookingRecord.razorpayPaymentId || "").trim(),
        );
        const showRefund =
          hasRzp && ["PENDING", "PROCESSING", "PROCESSED", "FAILED"].includes(rStatus);
        if (!showRefund) return null;

        const cancelObj = (bookingRecord.cancellation as Record<string, unknown> | undefined) || {};
        const chargeAmt = Number(cancelObj.chargeAmount || 0);
        const chargePct = Number(cancelObj.chargePercent || 0);
        const refundablePaise = Math.round(
          Number(bookingRecord.refundableAmountPaise || Number(cancelObj.refundAmount || 0) * 100),
        );
        const refundedPaise = Math.round(
          Number(
            bookingRecord.refundedAmountPaise ||
              Number(bookingRecord.refundedTotalAmount || 0) * 100 ||
              (rStatus === "PROCESSED" ? refundablePaise : 0),
          ),
        );
        const displayRefundAmt =
          (rStatus === "PROCESSED" ? refundedPaise : refundablePaise) / 100;
        const refundId = String(
          bookingRecord.refundId ||
            (bookingRecord.refund as { refundId?: string } | undefined)?.refundId ||
            "",
        ).trim();
        const refundCredited =
          bookingRecord.refundCredited === true || Boolean(bookingRecord.refundCreditedAt);

        const parseTime = (raw: unknown): string | null => {
          if (!raw) return null;
          const d =
            raw instanceof Date
              ? raw
              : typeof (raw as { toDate?: () => Date })?.toDate === "function"
                ? (raw as { toDate: () => Date }).toDate()
                : new Date(raw as string | number);
          return d && !Number.isNaN(d.getTime()) ? formatIstDateTime(d) : null;
        };

        const cancelledAtStr = parseTime(bookingRecord.cancelledAt || cancelObj.cancelledAt);
        const processedAtStr = parseTime(
          bookingRecord.refundProcessedAt ||
            (bookingRecord.refund as { processedAt?: unknown } | undefined)?.processedAt,
        );
        const creditedAtStr = parseTime(bookingRecord.refundCreditedAt);

        const isProcessed = rStatus === "PROCESSED";
        const isPending = rStatus === "PENDING" || rStatus === "PROCESSING";
        const isFailed = rStatus === "FAILED";

        const refundSteps = [
          {
            key: "cancelled",
            label: "Booking Cancelled",
            done: true,
            active: false,
            meta: [
              cancelledAtStr,
              chargeAmt > 0
                ? `${chargePct}% fee (₹${chargeAmt.toLocaleString("en-IN")}) deducted`
                : "Free cancellation policy applied",
            ]
              .filter(Boolean)
              .join(" · "),
          },
          {
            key: "pending",
            label: "Refund Pending",
            done: isProcessed,
            active: isPending || isFailed,
            meta: isFailed
              ? "Refund retry queued with admin team"
              : isPending
                ? `Refund request sent to admin (₹${displayRefundAmt.toLocaleString("en-IN")})`
                : `Refund initiated for ₹${displayRefundAmt.toLocaleString("en-IN")}`,
          },
          {
            key: "processed",
            label: "Refund Processed",
            done: isProcessed,
            active: isProcessed && !refundCredited,
            meta: isProcessed
              ? [
                  `₹${displayRefundAmt.toLocaleString("en-IN")} refunded`,
                  refundId ? `ID: ${refundId}` : "",
                  processedAtStr || "",
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "Waiting for Razorpay refund confirmation",
          },
          {
            key: "credited",
            label: "Credited to Original Payment Method",
            done: refundCredited,
            active: false,
            meta: refundCredited
              ? creditedAtStr
                ? `Credited · ${creditedAtStr}`
                : "Credited"
              : isProcessed
                ? "Usually reflects in 5–7 business days"
                : "Pending processing",
          },
        ];

        return (
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-[#0a0f1c]">Refund Timeline</h2>
              <span
                className={[
                  "rounded-full px-3 py-0.5 text-xs font-bold",
                  isProcessed
                    ? "bg-emerald-100 text-emerald-800"
                    : isFailed
                      ? "bg-rose-100 text-rose-700"
                      : "bg-amber-100 text-amber-800",
                ].join(" ")}
              >
                {isProcessed
                  ? refundCredited
                    ? "Credited"
                    : "Refund Processed"
                  : isFailed
                    ? "Refund Retrying"
                    : "Refund Pending"}
              </span>
            </div>

            <div className="mt-5 ml-2 space-y-0 border-l-2 border-slate-200 pl-6">
              {refundSteps.map((step) => (
                <div key={step.key} className="relative pb-5 last:pb-0">
                  <span
                    className={[
                      "absolute -left-[31px] top-0 flex size-6 items-center justify-center rounded-full ring-4 ring-white",
                      step.done
                        ? "bg-emerald-600 text-white"
                        : step.active
                          ? "bg-[#C86A37] text-white"
                          : "bg-slate-200",
                    ].join(" ")}
                  >
                    {step.done ? <Check className="size-3.5" /> : null}
                  </span>
                  <div
                    className={[
                      "text-sm font-bold",
                      step.active ? "text-[#C86A37]" : step.done ? "text-[#0a0f1c]" : "text-slate-400",
                    ].join(" ")}
                  >
                    {step.label}
                  </div>
                  {step.meta ? (
                    <div className="mt-0.5 text-xs text-[#64748b]">{step.meta}</div>
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        );
      })()}

      {technician && !isTerminal ? (
        <LivePartnerTracking booking={booking} technician={technician} />
      ) : null}

      {/* 4. SERVICE PARTNER DETAIL SECTION */}
      {partnerAssigned ? (
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6">
          <h2 className="text-base font-extrabold text-[#0a0f1c]">Service Partner Detail</h2>
          <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="relative size-14 shrink-0 overflow-hidden rounded-full border border-[#C86A37]/25 bg-slate-100">
                {partnerPhoto ? (
                  <Image
                    src={partnerPhoto}
                    alt={partnerName}
                    fill
                    sizes="56px"
                    className="object-cover"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center text-slate-400">
                    <User className="size-6" />
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-extrabold text-[#0a0f1c]">{partnerName}</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                    <ShieldCheck className="size-3 text-emerald-600" />
                    Verified Partner
                  </span>
                </div>
                {partnerRating ? (
                  <div className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-[#0a0f1c]">
                    <Star className="size-3.5 fill-amber-400 text-amber-400" />
                    <span>{partnerRating}</span>
                    <span className="font-medium text-slate-500">rating</span>
                  </div>
                ) : (
                  <div className="mt-1 text-xs font-medium text-slate-500">
                    Background checked &amp; trained
                  </div>
                )}
              </div>
            </div>

            {!isTerminal ? (
              <div className="flex flex-col items-start gap-2 sm:items-end">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={callGate.checkingCall}
                    onClick={() => {
                      setCallLockedNotice(null);
                      if (!callGate.eligible) {
                        setCallLockedNotice(
                          formatCustomerCallLockedMessage(callGate.unlockAtLabel, callGate.reason),
                        );
                        return;
                      }
                      void callGate.placeVerifiedCall(booking.id, (msg) =>
                        setCallLockedNotice(msg),
                      );
                    }}
                    className={[
                      "inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-xs font-bold transition active:scale-95",
                      callGate.eligible
                        ? "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                        : "border-slate-200 bg-slate-50 text-slate-500",
                    ].join(" ")}
                  >
                    {callGate.checkingCall ? (
                      <Loader2 className="size-3.5 animate-spin text-[#C86A37]" />
                    ) : callGate.eligible ? (
                      <Phone className="size-3.5 text-[#C86A37]" />
                    ) : (
                      <Lock className="size-3.5 text-slate-400" />
                    )}
                    <span>
                      {callGate.eligible
                        ? "Call"
                        : callGate.unlockAtLabel
                          ? `Call @ ${callGate.unlockAtLabel}`
                          : "Call Locked"}
                    </span>
                  </button>
                  {user ? (
                    <BookingChatLauncher
                      bookingId={booking.id}
                      booking={booking}
                      mode="booking"
                      label="Chat"
                      counterpartyName={partnerName}
                    />
                  ) : null}
                </div>
                {callLockedNotice ? (
                  <p className="max-w-xs rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900">
                    {callLockedNotice}
                  </p>
                ) : null}
              </div>
            ) : (
              <span className="inline-flex self-start rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-500 sm:self-auto">
                Call &amp; Chat closed
              </span>
            )}
          </div>
        </section>
      ) : null}

      {/* 5. RESCHEDULE VISIT SECTION */}
      {!hasStarted && !isTerminal ? (
        <BookingReschedulePanel booking={booking} bookingId={booking.id} />
      ) : null}

      {/* 6. BILL SUMMARY SECTION */}
      <section className="rounded-xl border border-[#C86A37]/25 bg-[#FFF7ED]/50 p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#C86A37]">
            Bill Summary
          </h2>
          <span
            className={[
              "rounded-full px-2.5 py-0.5 text-[11px] font-bold",
              isPaidOnline
                ? "bg-emerald-100 text-emerald-800"
                : isCancelled
                  ? "bg-slate-200 text-slate-700"
                  : "bg-white text-slate-700",
            ].join(" ")}
          >
            {paymentStatusStr === "CASH_COLLECTED"
              ? "Cash Collected"
              : isPaidOnline
                ? "Paid Online"
                : isCancelled
                  ? "Cancelled"
                  : "Pay Later / Due"}
          </span>
        </div>

        <div className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-[#64748b]">Service charge</span>
            <span className="font-medium text-[#0a0f1c]">₹{serviceCharge}</span>
          </div>
          {addedServicesAmount > 0 ? (
            <div className="flex justify-between">
              <span className="text-[#64748b]">Additional services</span>
              <span className="font-medium text-[#0a0f1c]">₹{addedServicesAmount}</span>
            </div>
          ) : null}
          {sparePartValue > 0 ? (
            <div className="flex justify-between">
              <span className="text-[#64748b]">Spare parts</span>
              <span className="font-medium text-[#0a0f1c]">₹{sparePartValue}</span>
            </div>
          ) : null}
          {visitingCharge > 0 ? (
            <div className="flex justify-between">
              <span className="text-[#64748b]">Visiting charge</span>
              <span className="font-medium text-[#0a0f1c]">₹{visitingCharge}</span>
            </div>
          ) : null}
          {convenienceFee > 0 ? (
            <div className="flex justify-between">
              <span className="text-[#64748b]">Platform &amp; Convenience Fee</span>
              <span className="font-medium text-[#0a0f1c]">₹{convenienceFee}</span>
            </div>
          ) : null}
          {gstAmount > 0 ? (
            <div className="flex justify-between">
              <span className="text-[#64748b]">Taxes &amp; GST</span>
              <span className="font-medium text-[#0a0f1c]">₹{gstAmount}</span>
            </div>
          ) : null}
          {discountAmount > 0 ? (
            <div className="flex justify-between text-emerald-700">
              <span>Promo discount</span>
              <span>-₹{discountAmount}</span>
            </div>
          ) : null}
          <div className="flex justify-between border-t border-orange-200 pt-3 text-base">
            <span className="font-bold text-[#0a0f1c]">Total Payable</span>
            <span className="font-black text-[#0a0f1c]">₹{total}</span>
          </div>
        </div>

        {/* Pending Online Payment CTA */}
        {!isPaidOnline && !isCancelled ? (
          <div className="mt-4 border-t border-orange-200/80 pt-4">
            <Button
              className="w-full rounded-full bg-[#C86A37] px-6 font-bold text-white shadow-sm hover:bg-[#A85028] sm:w-auto"
              disabled={payOnlineBusy || !user}
              onClick={() => void handlePayOnline()}
            >
              {payOnlineBusy ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" /> Opening Razorpay...
                </>
              ) : (
                <>
                  <CreditCard className="mr-2 size-4" />{" "}
                  {payOnlineError ? `Retry Payment · ₹${total}` : `Pay Now ₹${total}`}
                </>
              )}
            </Button>
            {payOnlineError ? (
              <p className="mt-2 text-xs font-semibold text-red-600">{payOnlineError}</p>
            ) : null}
          </div>
        ) : null}

        {/* Download Invoice inside Bill Summary when Completed or Invoice exists */}
        {isCompleted || hasInvoice ? (
          <div className="mt-4 border-t border-orange-200/80 pt-4">
            <Button
              type="button"
              variant="outline"
              className="w-full rounded-full border-[#C86A37]/40 bg-white font-bold text-[#C86A37] hover:bg-[#FFF7ED] sm:w-auto"
              disabled={invoiceBusy || !user}
              onClick={() => {
                void (async () => {
                  if (!user) return;
                  setInvoiceBusy(true);
                  setInvoiceError(null);
                  try {
                    const token = await user.getIdToken();
                    let pdfUrl = String(booking.invoicePdfUrl || "").trim();
                    if (!/res\.cloudinary\.com/i.test(pdfUrl)) {
                      const generated = await fetch("/api/invoices/generate", {
                        method: "POST",
                        headers: {
                          Authorization: `Bearer ${token}`,
                          "Content-Type": "application/json",
                        },
                        body: JSON.stringify({
                          bookingId: booking.id,
                          force: false,
                          sendEmail: false,
                        }),
                      });
                      const payload = (await generated.json().catch(() => ({}))) as {
                        error?: string;
                        pdfUrl?: string;
                        invoicePdfUrl?: string;
                      };
                      pdfUrl = String(payload.pdfUrl || payload.invoicePdfUrl || "").trim();
                      if (!generated.ok && !/res\.cloudinary\.com/i.test(pdfUrl)) {
                        throw new Error(payload.error || "Invoice is not ready yet");
                      }
                    }
                    await downloadOwnInvoicePdf({
                      bookingId: booking.id,
                      token,
                      pdfUrl,
                      fileName: booking.invoiceNumber
                        ? `${booking.invoiceNumber}.pdf`
                        : undefined,
                    });
                  } catch (e) {
                    setInvoiceError(
                      e instanceof Error ? e.message : "Could not download invoice",
                    );
                  } finally {
                    setInvoiceBusy(false);
                  }
                })();
              }}
            >
              {invoiceBusy ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" /> Preparing invoice...
                </>
              ) : (
                <>
                  <FileDown className="mr-2 size-4" /> Download Invoice
                </>
              )}
            </Button>
            {booking.invoiceNumber ? (
              <p className="mt-2 text-xs text-[#64748b]">Invoice: {booking.invoiceNumber}</p>
            ) : null}
            {invoiceError ? (
              <p className="mt-2 text-xs font-semibold text-red-600">{invoiceError}</p>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Optional Evidence & Rating Sections */}
      {Array.isArray(booking.pauseHistory) && booking.pauseHistory.length > 0 ? (
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6">
          <h2 className="text-base font-extrabold text-[#0a0f1c]">
            Pause &amp; Resume Evidence
          </h2>
          <div className="mt-4 space-y-4">
            {(booking.pauseHistory as Array<Record<string, unknown>>).map((entry, idx) => (
              <div key={idx} className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm">
                <div className="font-semibold text-[#0a0f1c]">
                  Reason: {String(entry.reason || "Follow-up visit")}
                </div>
                {entry.expectedReturnDate ? (
                  <div className="mt-0.5 text-xs text-[#64748b]">
                    Return schedule: {String(entry.expectedReturnDate)} ·{" "}
                    {String(entry.expectedReturnSlotLabel || "")}
                  </div>
                ) : null}
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {entry.damagedPartImageUrl ? (
                    <div>
                      <div className="mb-1 text-xs font-medium text-[#64748b]">
                        Inspection Photo
                      </div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={String(entry.damagedPartImageUrl)}
                        alt="Inspection photo"
                        loading="lazy"
                        className="h-36 w-full rounded-lg border object-cover"
                      />
                    </div>
                  ) : null}
                  {entry.resumePartImageUrl ? (
                    <div>
                      <div className="mb-1 text-xs font-medium text-emerald-700">
                        Resumed Progress Photo
                      </div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={String(entry.resumePartImageUrl)}
                        alt="Work resumed progress"
                        loading="lazy"
                        className="h-36 w-full rounded-lg border object-cover"
                      />
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {Array.isArray(bookingRecord.completionPhotos) &&
      (bookingRecord.completionPhotos as Array<{ url?: string }>).length > 0 ? (
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6">
          <h2 className="text-base font-extrabold text-[#0a0f1c]">Completed Job Photos</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {(bookingRecord.completionPhotos as Array<{ url?: string }>).map((ph, idx) =>
              ph?.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={idx}
                  src={ph.url}
                  alt={`Completion proof ${idx + 1}`}
                  loading="lazy"
                  className="h-32 w-full rounded-xl border object-cover"
                />
              ) : null,
            )}
          </div>
        </section>
      ) : null}

      {isCompleted ? (
        <section className="rounded-xl border border-[#C86A37]/25 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-2xl bg-[#FFF7ED] text-[#C86A37]">
                <Star className="size-6 fill-[#F59E0B] text-[#F59E0B]" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#0a0f1c]">
                  {booking.customerRating != null
                    ? "Your Rating & Review"
                    : "Rate Your Service Experience"}
                </h2>
                <p className="text-xs text-[#64748b]">
                  {booking.customerRating != null
                    ? "Thank you for reviewing this service"
                    : "Share your rating and feedback"}
                </p>
              </div>
            </div>
            {booking.customerRating != null ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                <ShieldCheck className="size-3.5 text-emerald-600" />
                Verified
              </span>
            ) : null}
          </div>

          {booking.customerRating != null ? (
            <div className="mt-4 rounded-2xl border border-gray-100 bg-gray-50/70 p-4">
              <StarRatingDisplay rating={Number(booking.customerRating)} size={20} showText />
              {booking.customerReview ? (
                <p className="mt-2.5 text-sm leading-relaxed text-[#334155]">
                  &ldquo;{String(booking.customerReview)}&rdquo;
                </p>
              ) : null}
              <div className="mt-4 flex items-center justify-between border-t border-gray-200/60 pt-3">
                <span className="text-xs text-[#94a3b8]">Review submitted</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setReviewModalOpen(true)}
                  className="rounded-full border-[#C86A37]/30 text-xs font-semibold text-[#C86A37] hover:bg-[#FFF7ED]"
                >
                  <Edit3 className="mr-1.5 size-3.5" />
                  Edit Review
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex flex-col items-center justify-between gap-3 rounded-2xl border border-dashed border-[#C86A37]/30 bg-[#FFF7ED]/50 p-4 sm:flex-row">
              <span className="text-sm font-medium text-[#64748b]">
                Takes less than 30 seconds
              </span>
              <Button
                type="button"
                onClick={() => setReviewModalOpen(true)}
                className="w-full rounded-full bg-[#C86A37] font-bold text-white shadow-sm hover:bg-[#A85028] sm:w-auto"
              >
                <Star className="mr-1.5 size-4 fill-white" />
                Write a Review
              </Button>
            </div>
          )}

          {googleReviewUrl ? (
            <div className="mt-4 border-t border-gray-100 pt-3 text-center">
              <a
                href={googleReviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-[#C86A37] hover:underline"
              >
                Also leave a review on Google &rarr;
              </a>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* 7. HELP SECTION (Support Chat, Cancel Booking, Warranty Revisit) */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-[#C86A37]">
            <HelpCircle className="size-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[#0a0f1c]">Help &amp; Support</h2>
            <p className="mt-0.5 text-xs text-[#64748b]">
              Chat with our support team, cancel an eligible visit, or claim a warranty revisit.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          {user ? (
            <BookingChatLauncher
              bookingId={booking.id}
              mode="customer_support"
              label="Help & Support Chat"
            />
          ) : null}

          {canCancel ? (
            <Button
              type="button"
              variant="outline"
              className="rounded-full border-red-200 text-red-700 hover:bg-red-50"
              onClick={() => {
                setCancelError(null);
                setCancelModalOpen(true);
              }}
            >
              Cancel Booking
            </Button>
          ) : null}

          {canClaimFreeRevisit ? (
            <Link
              href={`${getBookPath({
                id: String(booking.serviceId || ""),
                name: String(booking.serviceName || ""),
              })}?revisitFrom=${booking.id}`}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-emerald-600 px-4 text-xs font-bold text-white transition hover:bg-emerald-700"
            >
              <ShieldCheck className="size-3.5" />
              Warranty Revisit ({revisitLeft} left)
            </Link>
          ) : null}

          <Link
            href="/refund"
            className="inline-flex h-10 items-center rounded-full border border-slate-200 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Cancellation Policy
          </Link>
        </div>

        {canCancel ? (
          <p className="mt-3 text-xs text-[#64748b]">
            Free cancellation up to 2 hours before the slot. Within 2 hours, a 5% fee applies.
            {cancelEval.reason === "LATE_FEE"
              ? ` Late cancellation fee: ₹${cancelEval.chargeAmount}. Refund: ₹${cancelEval.refundAmount}.`
              : ""}
          </p>
        ) : null}
      </section>

      {/* Cancel Confirmation Modal (Portalized at z-[9990]/[9995]) */}
      {cancelModalOpen && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-[9990] flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
              onClick={() => {
                if (!cancelling) setCancelModalOpen(false);
              }}
            >
              <div
                className="relative z-[9995] w-full max-w-md rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-10 items-center justify-center rounded-full bg-red-100 text-red-600">
                      <AlertTriangle className="size-5" />
                    </div>
                    <div>
                      <h3 className="text-lg font-extrabold text-[#0a0f1c]">
                        Cancel This Booking?
                      </h3>
                      <p className="text-xs text-[#64748b]">{serviceTitle}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => setCancelModalOpen(false)}
                    className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    aria-label="Close"
                  >
                    <X className="size-5" />
                  </button>
                </div>

                <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
                  {cancelEval.reason === "LATE_FEE" ? (
                    <span>
                      Because your scheduled slot is under 2 hours away, a{" "}
                      <strong>5% cancellation fee (₹{cancelEval.chargeAmount})</strong> applies.
                      {isPaidOnline ? ` Refund amount: ₹${cancelEval.refundAmount}.` : ""}
                    </span>
                  ) : (
                    <span>
                      <strong>Free cancellation applies.</strong>{" "}
                      {isPaidOnline
                        ? `Full refund of ₹${cancelEval.refundAmount} will be processed to your original payment method.`
                        : "No cancellation charges apply."}
                    </span>
                  )}
                </div>

                <div className="mt-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Select a reason
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {CANCEL_REASONS.map((r) => (
                      <button
                        key={r}
                        type="button"
                        disabled={cancelling}
                        onClick={() => setCancelReason(r)}
                        className={[
                          "rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                          cancelReason === r
                            ? "border-[#C86A37] bg-[#FFF7ED] text-[#C86A37]"
                            : "border-slate-200 text-slate-600 hover:border-slate-300",
                        ].join(" ")}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                {cancelError ? (
                  <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                    {cancelError}
                  </p>
                ) : null}

                <div className="mt-6 flex gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={cancelling}
                    onClick={() => setCancelModalOpen(false)}
                    className="flex-1 rounded-full"
                  >
                    Keep Booking
                  </Button>
                  <Button
                    type="button"
                    disabled={cancelling}
                    onClick={() => void onConfirmCancel()}
                    className="flex-1 rounded-full bg-red-600 font-bold text-white hover:bg-red-700"
                  >
                    {cancelling ? (
                      <>
                        <Loader2 className="mr-2 size-4 animate-spin" /> Cancelling...
                      </>
                    ) : (
                      "Yes, Cancel Booking"
                    )}
                  </Button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {booking ? (
        <ReviewModal
          isOpen={reviewModalOpen}
          onClose={() => setReviewModalOpen(false)}
          bookingId={booking.id}
          serviceName={serviceTitle}
          initialRating={
            typeof booking.customerRating === "number" ? booking.customerRating : 5
          }
          initialComment={String(booking.customerReview || "")}
          onSuccess={(rev) => {
            setBookingSnap((prev) =>
              prev && prev.booking
                ? {
                    ...prev,
                    booking: {
                      ...prev.booking,
                      customerRating: rev.rating,
                      customerReview: rev.comment,
                      hasReview: true,
                    },
                  }
                : prev,
            );
          }}
        />
      ) : null}
    </div>
  );
}
