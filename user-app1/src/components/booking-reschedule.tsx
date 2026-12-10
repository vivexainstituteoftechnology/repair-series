"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar, Clock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useRegisterOverlay } from "@/lib/navigation/overlay-stack";
import { rescheduleBooking } from "@/lib/booking/reschedule";
import { parseDurationMinutes } from "@/lib/booking/duration";
import { evaluateReschedule, slotStartMsFromBooking } from "@/lib/booking/cancellationPolicy";
import {
  formatDateKeyLabel,
  formatSlotStartTime,
  getDateOptions,
  groupSlotsByTimeOfDay,
  type BookingSlotDef,
} from "@/lib/booking/slots";
import { useRealtimeAvailableSlots } from "@/hooks/use-realtime-available-slots";
import type { BookingDoc, ServiceDoc } from "@/lib/booking/types";
import { getDb } from "@/lib/firebase/firestore";
import { loadService } from "@/lib/services/helpers";
import { requireOnlineForBooking } from "@/lib/network/online-check";

type Props = {
  booking: BookingDoc;
  bookingId: string;
};

export function BookingReschedulePanel({ booking, bookingId }: Props) {
  const { user } = useAuth();
  const db = useMemo(() => getDb(), []);
  const [open, setOpen] = useState(false);
  const [service, setService] = useState<ServiceDoc | null>(null);
  const [dateKey, setDateKey] = useState("");
  const [slot, setSlot] = useState<BookingSlotDef | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  useRegisterOverlay(open, () => {
    if (!saving) setOpen(false);
  });

  const status = String(booking.status ?? "").trim();
  const isUpcomingStatus = ["New", "Assigned", "pending"].includes(status);
  const gate = evaluateReschedule({
    slotStartMs: slotStartMsFromBooking(booking as unknown as Record<string, unknown>),
  });

  const addr = (booking.address || {}) as { lat?: number; lng?: number };
  const lat = Number(addr.lat ?? booking.latitude);
  const lng = Number(addr.lng ?? booking.longitude);

  useEffect(() => {
    if (!db || !booking.serviceId || !open) return;
    let cancelled = false;
    void loadService(db, String(booking.serviceId)).then((s) => {
      if (!cancelled) setService(s);
    });
    return () => {
      cancelled = true;
    };
  }, [db, booking.serviceId, open]);

  const dateOptions = useMemo(() => getDateOptions(), []);
  const effectiveDate = dateKey || dateOptions[0]?.key || "";
  const bookingRecord = booking as unknown as Record<string, unknown>;
  const durationMinutes =
    Number(bookingRecord.durationMinutes) ||
    parseDurationMinutes(service?.duration, 60);

  const { availableSlots, loading: slotsLoading } = useRealtimeAvailableSlots({
    service,
    dateKey: effectiveDate,
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
    durationMinutes,
    enabled: open && isUpcomingStatus && gate.allowed,
    refreshToken,
  });

  if (!isUpcomingStatus) return null;

  const groupedAvailable = groupSlotsByTimeOfDay(availableSlots);
  const slotGroups = groupedAvailable;

  const onSave = async () => {
    if (!db || !user || !slot || saving) return;
    setError(null);
    setOk(null);
    try {
      await requireOnlineForBooking();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "You're currently offline. Please connect to the internet to confirm your booking.",
      );
      return;
    }
    setSaving(true);
    try {
      await rescheduleBooking(db, {
        bookingId,
        customerId: user.uid,
        dateKey: effectiveDate,
        slotId: slot.id,
        slotIndex: slot.slotIndex,
        startMin: slot.startMin,
        endMin: slot.endMin,
        durationMinutes: slot.durationMinutes ?? durationMinutes,
        reservedSlotIndices: slot.touchedSlotIndices,
      });
      setOk("Booking rescheduled successfully.");
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reschedule.");
      setSlot(null);
      setRefreshToken((r) => r + 1);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0a0f1c] sm:text-lg">Reschedule Visit</h2>
          <p className="mt-1 text-xs text-[#64748b] sm:text-sm">
            {gate.allowed
              ? "Free reschedule up to 2 hours before your scheduled time."
              : gate.reason === "AT_SLOT"
                ? "Reschedule is unavailable once the slot start time is reached."
                : "Rescheduling closes 2 hours before the scheduled visit."}
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
          <Clock className="size-3 text-[#C86A37]" />
          {durationMinutes} min
        </span>
      </div>

      {ok ? (
        <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
          {ok}
        </p>
      ) : null}
      {error ? (
        <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
          {error}
        </p>
      ) : null}

      {!open ? (
        <Button
          variant="outline"
          disabled={!gate.allowed}
          className="mt-4 w-full rounded-full border-[#C86A37]/40 text-[#C86A37] hover:bg-[#FFF7ED] sm:w-auto"
          onClick={() => {
            setOpen(true);
            setError(null);
            setOk(null);
            setDateKey(dateOptions[0]?.key || "");
            setSlot(null);
          }}
        >
          <Calendar className="mr-2 size-4" />
          Reschedule visit
        </Button>
      ) : (
        <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
          <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
            {dateOptions.map((d) => (
              <button
                key={d.key}
                type="button"
                onClick={() => {
                  setDateKey(d.key);
                  setSlot(null);
                }}
                className={[
                  "shrink-0 rounded-2xl border px-3.5 py-2 text-xs font-bold transition-colors",
                  effectiveDate === d.key
                    ? "border-[#C86A37] bg-[#FFF7ED] text-[#C86A37]"
                    : "border-slate-200 bg-white text-slate-600 hover:border-[#C86A37]/30",
                ].join(" ")}
              >
                {formatDateKeyLabel(d.key)}
              </button>
            ))}
          </div>

          {slotsLoading ? (
            <div className="flex items-center gap-2 py-2 text-sm text-[#64748b]">
              <Loader2 className="size-4 animate-spin text-[#C86A37]" /> Finding open {durationMinutes}-min slots…
            </div>
          ) : slotGroups.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-3 text-xs font-medium text-[#64748b]">
              No available slots for this day. Try another date above.
            </p>
          ) : (
            <div className="space-y-3">
              {slotGroups.map((group) => (
                <div key={group.key}>
                  <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    {group.label}
                  </p>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {group.slots.map((s) => {
                      const isSelected = slot?.id === s.id;
                      const startLabel =
                        s.startMin != null ? formatSlotStartTime(s.startMin) : s.shortLabel;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setSlot(s)}
                          className={[
                            "rounded-xl border px-2 py-2 text-center text-xs font-bold tabular-nums transition-all active:scale-95",
                            isSelected
                              ? "border-[#C86A37] bg-[#C86A37] text-white shadow-xs"
                              : "border-slate-200 bg-white text-slate-800 hover:border-[#C86A37]/40 hover:bg-[#FFF7ED]/50",
                          ].join(" ")}
                        >
                          <div>{startLabel}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              {slot ? (
                <div className="rounded-xl border border-[#C86A37]/30 bg-[#FFF7ED] px-3 py-2 text-xs font-semibold text-[#9a3412]">
                  Selected: <span className="font-extrabold">{slot.label}</span> ({durationMinutes} min service window)
                </div>
              ) : null}
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              variant="outline"
              className="rounded-full"
              disabled={saving}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              className="rounded-full bg-[#C86A37] text-white hover:bg-[#A85028]"
              disabled={!slot || saving}
              onClick={() => void onSave()}
            >
              {saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
              Confirm new time
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
