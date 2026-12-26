"use client";

import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { RemoteImage as Image } from "@/components/remote-image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  CreditCard,
  Edit3,
  ExternalLink,
  FileDown,
  HelpCircle,
  Loader2,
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
import { useRegisterOverlay } from "@/lib/navigation/overlay-stack";
import { formatAddressForDisplay } from "@/lib/booking/address";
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
  getBookingTimeline,
  getEffectiveBookingStatusColor,
  getEffectiveBookingStatusLabel,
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

export function BookingDetail({ bookingId }: { bookingId: string }) {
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
  } | null>(null);
  const [googleReviewUrl, setGoogleReviewUrl] = useState("");
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState<string>(CANCEL_REASONS[0]);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const [payOnlineBusy, setPayOnlineBusy] = useState(false);
  const [payOnlineError, setPayOnlineError] = useState<string | null>(null);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const autoPayTriggeredRef = useRef<string | null>(null);

  useRegisterOverlay(cancelModalOpen, () => {
    if (!cancelling) setCancelModalOpen(false);
  });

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
    const unsub = onSnapshot(doc(db, "technicians", techId), (snap) => {
      if (snap.exists()) {
        setTechRecord({ techId, data: { id: snap.id, ...(snap.data() as object) } });
      } else {
        setTechRecord({ techId, data: null });
      }
    });
    return () => unsub();
  }, [db, booking?.technicianId]);

  useEffect(() => {
    if (!booking?.id) return;
    const st = normalizeStatus(booking.status);
    const isPendingTech = !booking.technicianId && st !== "completed" && st !== "cancelled" && st !== "canceled";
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
    (booking as { serviceImage?: string; image?: string } | null)?.serviceImage ||
      (booking as { image?: string } | null)?.image ||
      "",
  ).trim();

  useEffect(() => {
    if (!db || !booking?.serviceId) return;
    if (embeddedPolicyEnabled && embeddedServiceImage) return;
    const serviceId = String(booking.serviceId);
    let cancelled = false;
    void getDoc(doc(db, "services", serviceId))
      .then((snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          setServiceMetaRecord({ serviceId, revisitPolicy: null, imageUrl: null });
          return;
        }
        const data = snap.data() as {
          revisitPolicy?: Record<string, unknown>;
          image?: string;
          imageUrl?: string;
          homeImage?: string;
        };
        setServiceMetaRecord({
          serviceId,
          revisitPolicy: data.revisitPolicy || null,
          imageUrl: String(data.imageUrl || data.image || data.homeImage || "").trim() || null,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setServiceMetaRecord({ serviceId, revisitPolicy: null, imageUrl: null });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [db, booking?.serviceId, embeddedPolicyEnabled, embeddedServiceImage]);

  const technician =
    booking?.technicianId && techRecord?.techId === booking.technicianId ? techRecord.data : null;
  const serviceMeta =
    booking?.serviceId && serviceMetaRecord?.serviceId === String(booking.serviceId)
      ? serviceMetaRecord
      : null;

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-7 w-56 rounded-lg" />
            <Skeleton className="h-4 w-32 rounded-md" />
          </div>
          <Skeleton className="h-7 w-24 rounded-full" />
        </div>
        <div className="rounded-[24px] border border-black/5 bg-white p-5 shadow-xs space-y-4">
          <Skeleton className="h-5 w-40 rounded-md" />
          <SkeletonText lines={3} />
        </div>
        <div className="rounded-[24px] border border-black/5 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-3">
            <Skeleton className="size-12 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-36 rounded" />
              <Skeleton className="h-3.5 w-24 rounded" />
            </div>
          </div>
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
  const timeline = getBookingTimeline(booking);
  const total = getCustomerTotal(booking);
  const serviceCharge =
    Number(booking.serviceSubtotal ?? booking.serviceAmount ?? bookingRecord.servicePrice ?? booking.amount) || 0;
  const visitingCharge = Number(booking.visitingCharge) || 0;
  const convenienceFee =
    Number(booking.convenienceFee ?? booking.customerConvenienceFee ?? bookingRecord.customerPlatformFee ?? bookingRecord.quotedConvenienceFee) || 0;
  const addedServicesAmount = Number(bookingRecord.addedServicesAmount || 0) || 0;
  const sparePartValue = Number(bookingRecord.sparePartValue || 0) || 0;
  const discountAmount = Number(bookingRecord.discountAmount ?? bookingRecord.couponDiscount ?? 0) || 0;
  const gstAmount = Number(booking.gstAmount ?? booking.gst ?? 0) || 0;

  const statusNorm = normalizeStatus(booking.status);
  const isCompleted = statusNorm === "completed";
  const isCancelled = statusNorm === "cancelled" || statusNorm === "canceled";
  const isPaidOnline = isBookingOnlinePaid(bookingRecord);
  const paymentStatusStr = String(booking.paymentStatus || (bookingRecord.payment as { status?: string } | undefined)?.status || "").toUpperCase();

  const serviceThumb = embeddedServiceImage || serviceMeta?.imageUrl || "";
  const durationMinutes = Number(bookingRecord.durationMinutes || 0) || 0;

  const cancelEval = evaluateCancellation({
    slotStartMs: slotStartMsFromBooking(bookingRecord),
    paidAmount: bookingPaidAmount(bookingRecord),
    alreadyPaid: isPaidOnline,
  });
  const canCancel =
    ["New", "Assigned", "pending"].includes(String(booking.status ?? "").trim()) &&
    cancelEval.allowed;

  const showOtp =
    !isCompleted &&
    !isCancelled &&
    statusNorm !== "inprogress" &&
    statusNorm !== "started" &&
    booking.otp != null &&
    String(booking.otp).trim() !== "";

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
    <div className="space-y-4 pb-20 sm:space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/dashboard/bookings"
          className="inline-flex items-center text-sm font-semibold text-[#64748b] transition-colors hover:text-[#C86A37]"
        >
          <ArrowLeft className="mr-1.5 size-4" /> My Bookings
        </Link>
        <span className="text-xs font-semibold text-[#64748b]">
          {booking.bookingCode ?? `ID: ${booking.id.slice(-8).toUpperCase()}`}
        </span>
      </div>

      {/* 1. SERVICE INFORMATION AT TOP */}
      <section className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-start gap-4">
          <div className="relative size-16 shrink-0 overflow-hidden rounded-2xl border border-slate-100 bg-slate-50 sm:size-20">
            {serviceThumb ? (
              <Image
                src={serviceThumb}
                alt={booking.serviceName ?? "Service"}
                fill
                className="object-cover"
              />
            ) : (
              <div className="flex size-full items-center justify-center text-[#C86A37]">
                <Sparkles className="size-7" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h1 className="text-lg font-extrabold text-[#0a0f1c] sm:text-2xl">
                  {booking.serviceName ?? "Service"}
                </h1>
                {booking.variationName ? (
                  <p className="mt-0.5 text-xs font-semibold text-[#C86A37] sm:text-sm">
                    {booking.variationName}
                  </p>
                ) : null}
              </div>
              <span
                className={[
                  "shrink-0 rounded-full px-3 py-1 text-xs font-bold",
                  getEffectiveBookingStatusColor(booking),
                ].join(" ")}
              >
                {getEffectiveBookingStatusLabel(booking)}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#64748b]">
              <span>Booking ID: {booking.bookingCode ?? booking.id}</span>
              {durationMinutes > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                  <Clock className="size-3 text-[#C86A37]" /> ~{durationMinutes} min
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* 2. SELECTED DATE & TIME SLOT */}
      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#C86A37]">
            <Calendar className="size-4" />
            Scheduled Date &amp; Time
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs text-[#64748b]">Date</div>
              <div className="mt-0.5 text-sm font-bold text-[#0a0f1c]">
                {booking.bookingDate ?? booking.scheduledSlotDate ?? booking.date ?? "—"}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#64748b]">Time Slot</div>
              <div className="mt-0.5 text-sm font-bold text-[#0a0f1c]">
                {booking.slot ?? booking.scheduledSlotLabel ?? booking.time ?? "—"}
              </div>
            </div>
          </div>
        </div>

        {/* 3. CUSTOMER SERVICE ADDRESS */}
        <div className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#C86A37]">
              <MapPin className="size-4" />
              Service Address
            </div>
            {addrObj.type ? (
              <span className="rounded-full bg-[#FFF7ED] px-2.5 py-0.5 text-[11px] font-bold text-[#C86A37]">
                {String(addrObj.type)}
              </span>
            ) : null}
          </div>
          <p className="mt-2.5 text-sm font-medium leading-relaxed text-[#0a0f1c]">
            {formatAddressForDisplay(booking.address)}
          </p>
          {hasAddressCoords ? (
            <a
              href={`https://www.google.com/maps?q=${addrLat},${addrLng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#C86A37] hover:underline"
            >
              <ExternalLink className="size-3.5" /> View pin on Google Maps
            </a>
          ) : null}
        </div>
      </section>

      {/* 4. PAYMENT OPTION (Only shown if payment is still pending / Pay Later) */}
      {!isPaidOnline && !isCancelled ? (
        <section className="rounded-[24px] border border-orange-200 bg-orange-50/80 p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[#C86A37] text-white">
                <CreditCard className="size-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#0a0f1c] sm:text-lg">
                  Payment Pending — Pay Now
                </h2>
                <p className="mt-0.5 text-xs text-[#64748b] sm:text-sm">
                  Pay securely via UPI, Card, or Netbanking. Or pay after service completion.
                </p>
                {payOnlineError ? (
                  <p className="mt-2 text-xs font-semibold text-red-600">{payOnlineError}</p>
                ) : null}
              </div>
            </div>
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
                `Pay Now ₹${total}`
              )}
            </Button>
          </div>
        </section>
      ) : null}

      {/* Active workflow cards: OTP, Partner Payment Request, Pause Approval, Extras Approval */}
      {showOtp ? (
        <section className="rounded-[24px] border border-purple-200 bg-purple-50/90 p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-extrabold text-[#0a0f1c] sm:text-lg">
                Start Service OTP
              </h2>
              <p className="mt-0.5 text-xs text-[#64748b] sm:text-sm">
                Share this code with your partner when they reach your doorstep to begin work.
              </p>
            </div>
            <div className="rounded-2xl border border-purple-300 bg-white px-5 py-2.5 text-2xl font-black tracking-[0.25em] text-[#0a0f1c]">
              {String(booking.otp)}
            </div>
          </div>
        </section>
      ) : null}

      {user ? <BookingPaymentRequestBanner booking={booking} customerId={user.uid} /> : null}
      {user ? (
        <>
          <BookingStartFallbackApproval
            bookingId={booking.id}
            startFallbackRequest={
              (booking as unknown as Record<string, unknown>).startFallbackRequest as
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

      {/* 5. LIVE BOOKING STATUS TIMELINE */}
      <section className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-[#0a0f1c] sm:text-lg">
            Live Booking Status
          </h2>
          {isCancelled ? (
            <span className="rounded-full bg-red-100 px-3 py-0.5 text-xs font-bold text-red-700">
              Cancelled
            </span>
          ) : null}
        </div>

        <div className="mt-5 ml-2 space-y-0 border-l-2 border-[#C86A37]/25 pl-6">
          {timeline.map((step) => (
            <div key={step.key} className="relative pb-6 last:pb-0">
              <span
                className={[
                  "absolute -left-[31px] top-0 flex size-6 items-center justify-center rounded-full ring-4 ring-white",
                  step.done
                    ? "bg-[#25D366] text-white"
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
                  step.active ? "text-[#C86A37]" : "text-[#0a0f1c]",
                ].join(" ")}
              >
                {step.label}
              </div>
              {step.at ? (
                <div className="mt-0.5 text-xs text-[#64748b]">
                  {step.at.toLocaleString("en-IN", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </div>
              ) : null}
            </div>
          ))}
        </div>

        {!technician && !isCompleted && !isCancelled ? (
          <div className="mt-5 flex items-start gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/70 p-4">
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

      {/* 6. LIVE PARTNER TRACKING */}
      {technician && !isCompleted && !isCancelled ? (
        <LivePartnerTracking booking={booking} technician={technician} />
      ) : null}

      {/* 7. PARTNER DETAILS SECTION */}
      {technician ? (
        <section className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <h2 className="text-base font-extrabold text-[#0a0f1c] sm:text-lg">
            Assigned Service Partner
          </h2>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="relative size-14 shrink-0 overflow-hidden rounded-full border border-[#C86A37]/25 bg-slate-100">
                {technician.profilePhotoUrl ? (
                  <Image
                    src={technician.profilePhotoUrl}
                    alt={technician.name ?? "Partner"}
                    fill
                    className="object-cover"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center text-slate-400">
                    <User className="size-6" />
                  </div>
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-[#0a0f1c]">
                    {technician.name ?? "Service Partner"}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                    <ShieldCheck className="size-3 text-emerald-600" /> KYC Verified
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#64748b]">
                  {typeof technician.rating === "number" ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#0a0f1c]">
                      <Star className="size-3.5 fill-amber-400 text-amber-400" />
                      {technician.rating.toFixed(1)} rating
                    </span>
                  ) : null}
                  {technician.phone && !isCompleted && !isCancelled ? (
                    <span>Phone: {technician.phone}</span>
                  ) : null}
                </div>
              </div>
            </div>

            {!isCompleted && !isCancelled ? (
              <div className="flex flex-wrap items-center gap-2">
                {technician.phone ? (
                  <a
                    href={`tel:${technician.phone}`}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 shadow-2xs transition hover:bg-slate-50"
                  >
                    <Phone className="size-3.5 text-[#C86A37]" />
                    Call Partner
                  </a>
                ) : null}
                {user ? (
                  <BookingChatLauncher
                    bookingId={booking.id}
                    mode="booking"
                    counterpartyName={technician.name || undefined}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Pause/Resume & Completion Photos + Customer Rating */}
      {Array.isArray(booking.pauseHistory) && booking.pauseHistory.length > 0 ? (
        <section className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <h2 className="text-base font-extrabold text-[#0a0f1c] sm:text-lg">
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
        <section className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <h2 className="text-base font-extrabold text-[#0a0f1c] sm:text-lg">
            Completed Job Photos
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {(bookingRecord.completionPhotos as Array<{ url?: string }>).map((ph, idx) =>
              ph?.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={idx}
                  src={ph.url}
                  alt={`Completion proof ${idx + 1}`}
                  className="h-32 w-full rounded-xl border object-cover"
                />
              ) : null,
            )}
          </div>
        </section>
      ) : null}

      {isCompleted ? (
        <section className="rounded-[24px] border border-[#C86A37]/20 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-2xl bg-[#FFF7ED] text-[#C86A37]">
                <Star className="size-6 fill-[#F59E0B] text-[#F59E0B]" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#0a0f1c] sm:text-lg">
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

      {canClaimFreeRevisit ? (
        <section className="rounded-[24px] border border-[#C86A37]/30 bg-[#FFF7ED] p-5 text-center shadow-xs sm:p-6">
          <h2 className="text-base font-extrabold text-[#0a0f1c] sm:text-lg">
            Free revisit available
          </h2>
          <p className="mt-1.5 text-xs text-[#64748b] sm:text-sm">
            Same technician will handle this revisit. Remaining: {revisitLeft}
          </p>
          <Link
            href={`${getBookPath({
              id: String(booking.serviceId || ""),
              name: String(booking.serviceName || ""),
            })}?revisitFrom=${booking.id}`}
            className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#C86A37] px-6 py-2.5 text-sm font-bold text-white transition hover:bg-[#A85028]"
          >
            Claim Free Revisit
          </Link>
        </section>
      ) : null}

      {/* 8. RESCHEDULE BOOKING SECTION */}
      <BookingReschedulePanel booking={booking} bookingId={booking.id} />

      {/* 9. CANCEL BOOKING SECTION */}
      {canCancel ? (
        <section className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <h2 className="text-base font-extrabold text-[#0a0f1c] sm:text-lg">
            Cancel Booking
          </h2>
          <p className="mt-1 text-xs text-[#64748b] sm:text-sm">
            Free cancellation up to 2 hours before the slot. Within 2 hours, a 5% fee applies.
            {cancelEval.reason === "LATE_FEE"
              ? ` Late cancellation fee: ₹${cancelEval.chargeAmount}. Refund: ₹${cancelEval.refundAmount}.`
              : ""}
          </p>
          <Button
            variant="outline"
            className="mt-4 w-full rounded-full border-red-200 text-red-700 hover:bg-red-50 sm:w-auto"
            onClick={() => {
              setCancelError(null);
              setCancelModalOpen(true);
            }}
          >
            Cancel booking
          </Button>
        </section>
      ) : null}

      {/* 10. FULL PAYMENT SUMMARY */}
      <section className="rounded-[24px] border border-[#C86A37]/20 bg-[#FFF7ED]/60 p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#C86A37]">
            Payment Summary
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
              <span className="text-[#64748b]">Convenience &amp; safety fee</span>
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

        {isCompleted ? (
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
                  <FileDown className="mr-2 size-4" /> Download Invoice PDF
                </>
              )}
            </Button>
            {booking.invoiceNumber ? (
              <p className="mt-2 text-xs text-[#64748b]">
                Invoice: {booking.invoiceNumber}
              </p>
            ) : null}
            {invoiceError ? (
              <p className="mt-2 text-xs font-semibold text-red-600">{invoiceError}</p>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* 11. HELP / SUPPORT SECTION */}
      <section className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-[#C86A37]">
              <HelpCircle className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0a0f1c]">
                Need Help with This Booking?
              </h2>
              <p className="mt-0.5 text-xs text-[#64748b]">
                Reach our customer care team for instant support, refunds, or service questions.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {user ? (
              <BookingChatLauncher
                bookingId={booking.id}
                mode="customer_support"
                label="Booking Support Chat"
              />
            ) : null}
            <Link
              href="/contact"
              className="inline-flex h-10 items-center rounded-full border border-slate-200 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Contact Us
            </Link>
            <Link
              href="/refund"
              className="inline-flex h-10 items-center rounded-full border border-slate-200 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Cancellation Policy
            </Link>
          </div>
        </div>
      </section>

      {/* Cancel Confirmation Modal */}
      {cancelModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => {
            if (!cancelling) setCancelModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-t-[28px] bg-white p-6 shadow-xl sm:rounded-[28px]"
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
                  <p className="text-xs text-[#64748b]">
                    {booking.serviceName ?? "Service"}
                  </p>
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
                  {isPaidOnline
                    ? ` Refund amount: ₹${cancelEval.refundAmount}.`
                    : ""}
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
        </div>
      ) : null}

      {booking ? (
        <ReviewModal
          isOpen={reviewModalOpen}
          onClose={() => setReviewModalOpen(false)}
          bookingId={booking.id}
          serviceName={String(booking.serviceName || "Service")}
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
