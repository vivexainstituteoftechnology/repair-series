"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, ArrowRight, X } from "lucide-react";
import { doc, onSnapshot } from "firebase/firestore";
import { getDb } from "@/lib/firebase/firestore";
import { bookingDetailHref } from "@/lib/booking/routes";

export type BookingSuccessData = {
  bookingId: string;
  bookingCode: string;
  serviceName: string;
  scheduledDate: string;
  scheduledTime: string;
  totalAmount: number;
  paymentStatusLabel?: string;
};

export function BookingSuccessModal({
  data,
  onClose,
}: {
  data: BookingSuccessData | null;
  onClose?: () => void;
}) {
  const router = useRouter();
  const [partnerAssigned, setPartnerAssigned] = useState<string | null>(null);

  useEffect(() => {
    if (!data?.bookingId) return;
    const db = getDb();
    if (!db) return;

    const unsub = onSnapshot(doc(db, "bookings", data.bookingId), (snap) => {
      if (!snap.exists()) return;
      const b = snap.data() as Record<string, unknown>;
      const techName = String(b.technicianName || "").trim();
      const techId = String(b.technicianId || "").trim();
      if (techName || techId) {
        setPartnerAssigned(techName || "Verified Expert");
      }
    });

    return () => unsub();
  }, [data?.bookingId]);

  if (!data || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/55 p-4 animate-in fade-in duration-150">
      <div className="relative z-[9995] w-full max-w-md overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-lg">
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        ) : null}

        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex size-14 items-center justify-center rounded-full bg-[#059669] text-white">
            <Check className="size-7 stroke-[2.75]" />
          </div>

          <h2 className="text-xl font-bold text-[#0A0F1C] tracking-tight">
            Booking confirmed
          </h2>

          <p className="mt-1.5 text-sm text-[#64748B] leading-relaxed max-w-xs">
            {partnerAssigned ? (
              <span className="text-[#059669] font-medium">
                Technician <strong>{partnerAssigned}</strong> has been assigned to your service.
              </span>
            ) : (
              "We're matching you with the nearest available partner. You'll be notified once assigned."
            )}
          </p>

          <div className="mt-4 mb-5">
            {partnerAssigned ? (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-[#059669]">
                <CheckCircle2 className="size-3.5" />
                <span>Assigned: {partnerAssigned}</span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-semibold text-[#D97706]">
                <span className="size-2 rounded-full bg-[#D97706]" />
                <span>Finding nearest partner</span>
              </div>
            )}
          </div>

          {/* Hairline-divided booking summary */}
          <div className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] divide-y divide-[#E2E8F0] px-4 text-left">
            <div className="flex items-center justify-between py-2.5 text-xs">
              <span className="text-[#64748B] font-medium">Booking ID</span>
              <span className="font-mono font-semibold text-[#0A0F1C]">
                {data.bookingCode || data.bookingId.slice(-8).toUpperCase()}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5 text-xs">
              <span className="text-[#64748B] font-medium shrink-0">Service</span>
              <span className="font-semibold text-[#0A0F1C] text-right line-clamp-1">
                {data.serviceName}
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5 text-xs">
              <span className="text-[#64748B] font-medium">Scheduled</span>
              <span className="font-semibold text-[#0A0F1C]">
                {data.scheduledDate} · {data.scheduledTime}
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-[#0A0F1C] font-semibold">Total</span>
              <span className="font-bold text-[#0A0F1C] tabular-nums">
                ₹{Math.round(data.totalAmount).toLocaleString("en-IN")}
              </span>
            </div>
            {data.paymentStatusLabel ? (
              <div className="flex items-center justify-between py-2.5 text-xs">
                <span className="text-[#64748B] font-medium">Payment</span>
                <span className="font-semibold text-[#1E293B]">{data.paymentStatusLabel}</span>
              </div>
            ) : null}
          </div>

          <div className="mt-5 w-full space-y-2">
            <Link
              href={bookingDetailHref(data.bookingId)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#C86A37] text-sm font-semibold text-white transition-colors hover:bg-[#9A4206] active:scale-[0.98]"
            >
              <span>View booking details</span>
              <ArrowRight className="size-4" />
            </Link>
            <button
              type="button"
              onClick={() => {
                onClose?.();
                router.push("/dashboard/bookings");
              }}
              className="flex h-10 w-full items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#1E293B] hover:bg-slate-50 transition-colors"
            >
              Go to My Bookings
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
