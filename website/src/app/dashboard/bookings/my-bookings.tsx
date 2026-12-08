"use client";

import { collection, onSnapshot, query, where } from "firebase/firestore";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Calendar, Clock, Sparkles, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RemoteImage as Image } from "@/components/remote-image";
import { useAuth } from "@/hooks/use-auth";
import { formatAddressForDisplay } from "@/lib/booking/address";
import { bookingDetailHref } from "@/lib/booking/routes";
import {
  bookingMatchesDashboardTab,
  DASHBOARD_TABS,
  getEffectiveBookingStatusColor,
  getEffectiveBookingStatusLabel,
  normalizeStatus,
  type DashboardTabKey,
} from "@/lib/booking/status";
import type { BookingDoc } from "@/lib/booking/types";
import { getCustomerTotal } from "@/lib/booking/finance";
import { getDb } from "@/lib/firebase/firestore";
import { canClaimRevisit } from "@/lib/booking/revisit";
import { isBookingOnlinePaid } from "@/lib/booking/cancellationPolicy";
import { SectionPromoBanner } from "@/components/home/promo-banner";
import { SkeletonBookingCard } from "@/components/ui/skeleton";

export function MyBookings() {
  const { user, loading: authLoading } = useAuth();
  const db = useMemo(() => getDb(), []);

  const [active, setActive] = useState<DashboardTabKey>("all");
  const [snapshotState, setSnapshotState] = useState<{
    uid: string;
    rows: BookingDoc[];
    err: string | null;
  } | null>(null);

  useEffect(() => {
    if (authLoading || !db || !user) {
      return;
    }

    const q = query(collection(db, "bookings"), where("customerId", "==", user.uid));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows: BookingDoc[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Record<string, unknown>),
        }));
        rows.sort((a, b) => {
          const at = a.createdAt?.toDate?.()?.getTime() ?? 0;
          const bt = b.createdAt?.toDate?.()?.getTime() ?? 0;
          return bt - at;
        });
        setSnapshotState({ uid: user.uid, rows, err: null });
      },
      (e) => {
        setSnapshotState({ uid: user.uid, rows: [], err: e.message });
      },
    );

    return () => unsub();
  }, [authLoading, db, user]);

  const all = useMemo(
    () => (user && snapshotState?.uid === user.uid ? snapshotState.rows : []),
    [snapshotState, user],
  );
  const error =
    !authLoading && !db
      ? "Firebase is not configured."
      : user && snapshotState?.uid === user.uid
        ? snapshotState.err
        : null;
  const loading = authLoading || (Boolean(db && user) && snapshotState?.uid !== user?.uid);

  const tabCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of DASHBOARD_TABS) {
      map[t.key] = all.filter((b) => bookingMatchesDashboardTab(b, t.key)).length;
    }
    return map;
  }, [all]);

  const filtered = useMemo(
    () => all.filter((b) => bookingMatchesDashboardTab(b, active)),
    [active, all],
  );

  if (error) {
    return (
      <div className="mt-5 rounded-2xl border bg-card p-6">
        <div className="text-sm font-medium">Couldn&apos;t load bookings</div>
        <div className="mt-2 text-sm text-muted-foreground">{error}</div>
      </div>
    );
  }

  return (
    <div className="mt-4 md:mt-6">
      <div className="-mx-4 mb-3 md:mx-0">
        <SectionPromoBanner section="bookings" />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
        {DASHBOARD_TABS.map((t) => {
          const count = tabCounts[t.key] ?? 0;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActive(t.key)}
              className={[
                "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition-all sm:px-4 sm:text-sm",
                active === t.key
                  ? "border-[#C86A37] bg-[#C86A37] text-white shadow-xs"
                  : "border-slate-200 bg-white text-slate-700 hover:border-[#C86A37]/30 hover:bg-[#FFF7ED]",
              ].join(" ")}
            >
              <span>{t.label}</span>
              {count > 0 ? (
                <span
                  className={[
                    "rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none",
                    active === t.key
                      ? "bg-white/25 text-white"
                      : "bg-slate-100 text-slate-600",
                  ].join(" ")}
                >
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="mt-5 grid gap-3.5 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <SkeletonBookingCard key={idx} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-5 rounded-2xl border bg-white p-8 text-center shadow-xs">
          <div className="text-base font-bold text-[#0a0f1c]">
            No bookings in this section
          </div>
          <div className="mt-1.5 text-sm text-[#64748b]">
            Explore doorstep services and book a verified partner in minutes.
          </div>
          <Link href="/services" className="mt-4 inline-block">
            <Button variant="outline" size="lg" className="rounded-full">
              Browse services
            </Button>
          </Link>
        </div>
      ) : (
        <div className="mt-5 grid gap-3.5 md:grid-cols-2">
          {filtered.map((b) => {
            const rec = b as unknown as Record<string, unknown>;
            const thumb = String(rec.serviceImage || rec.image || "").trim();
            const variation = String(b.variationName || "").trim();
            const isPaid = isBookingOnlinePaid(rec);
            const total = getCustomerTotal(b);

            return (
              <Link
                key={b.id}
                href={bookingDetailHref(b.id)}
                className="group rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition-all active:scale-[0.99] hover:-translate-y-0.5 hover:border-[#C86A37]/40 hover:shadow-md sm:p-5"
              >
                <div className="flex items-start gap-3">
                  <div className="relative size-12 shrink-0 overflow-hidden rounded-xl border border-slate-100 bg-slate-50">
                    {thumb ? (
                      <Image
                        src={thumb}
                        alt={b.serviceName ?? "Service"}
                        fill
                        className="object-cover"
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center text-[#C86A37]">
                        <Sparkles className="size-5" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[#0a0f1c] sm:text-base">
                          {b.serviceName ?? "Service"}
                        </div>
                        {variation ? (
                          <div className="truncate text-xs font-medium text-[#C86A37]">
                            {variation}
                          </div>
                        ) : null}
                      </div>
                      <span
                        className={[
                          "shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                          getEffectiveBookingStatusColor(b),
                        ].join(" ")}
                      >
                        {getEffectiveBookingStatusLabel(b)}
                      </span>
                    </div>

                    <div className="mt-1 text-[11px] font-medium text-[#64748b]">
                      {b.bookingCode ?? `ID: ${b.id.slice(-8).toUpperCase()}`}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl bg-slate-50/80 px-3 py-2 text-xs text-[#334155]">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <Calendar className="size-3.5 text-[#C86A37]" />
                    {b.bookingDate ?? b.scheduledSlotDate ?? b.date ?? "—"}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium">
                    <Clock className="size-3.5 text-[#C86A37]" />
                    {b.slot ?? b.scheduledSlotLabel ?? b.time ?? "—"}
                  </span>
                </div>

                <div className="mt-2.5 line-clamp-1 text-xs text-[#64748b]">
                  {formatAddressForDisplay(b.address)}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-[#0a0f1c]">₹{total}</span>
                    <span
                      className={[
                        "rounded-full px-2 py-0.5 text-[10px] font-bold",
                        isPaid
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600",
                      ].join(" ")}
                    >
                      {isPaid ? "Paid" : "Pay Later"}
                    </span>
                  </div>
                  <span className="inline-flex items-center text-xs font-bold text-[#C86A37]">
                    View details <ArrowRight className="ml-1 size-3.5" />
                  </span>
                </div>

                {canClaimRevisit(rec) ? (
                  <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-3 py-1.5 text-xs font-bold text-green-700">
                    Free revisit available — tap to claim
                  </div>
                ) : null}

                {normalizeStatus(b.status) === "completed" ? (
                  b.customerRating != null ? (
                    <div className="mt-2.5 flex items-center justify-between rounded-xl border border-[#C86A37]/20 bg-[#FFF7ED]/70 px-3 py-1.5 text-xs text-[#0a0f1c]">
                      <span className="flex items-center gap-1 font-semibold text-[#C86A37]">
                        <Star className="size-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                        Rated {b.customerRating}/5
                      </span>
                      <span className="text-[11px] font-medium text-[#64748b]">
                        Edit Review &rarr;
                      </span>
                    </div>
                  ) : (
                    <div className="mt-2.5 flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
                      <span className="flex items-center gap-1">
                        <Star className="size-3.5 fill-amber-500 text-amber-500" />
                        Rate your experience
                      </span>
                      <span className="text-[11px] font-bold text-[#C86A37]">Write Review &rarr;</span>
                    </div>
                  )
                ) : null}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
