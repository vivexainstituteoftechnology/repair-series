"use client";

import { useEffect, useMemo, useState } from "react";
import type { BookingSlotDef } from "@/lib/booking/slots";
import type {
  RequiredCategoryGroup,
  SlotStatusItem,
} from "@/lib/booking/slot-allocation";
import { getServiceCategoryId } from "@/lib/booking/slot-availability";
import type { ServiceDoc } from "@/lib/booking/types";

/**
 * Fetches live slot availability via `/api/slots/available` (single server round-trip).
 * Avoids exposing `/technicians` and `/busySlots` publicly and eliminates O(N) WebSocket listeners.
 */
export function useRealtimeAvailableSlots(params: {
  service: ServiceDoc | null;
  dateKey: string;
  lat: number | null;
  lng: number | null;
  enabled: boolean;
  durationMinutes?: number;
  requiredGroups?: RequiredCategoryGroup[];
  refreshToken?: number;
}) {
  const {
    service,
    dateKey,
    lat,
    lng,
    enabled,
    durationMinutes = 60,
    requiredGroups,
    refreshToken = 0,
  } = params;

  const groupsKey = useMemo(
    () =>
      requiredGroups && requiredGroups.length > 0
        ? requiredGroups
            .map((g) => `${g.categoryId}:${g.serviceTypeId || ""}:${g.serviceCategoryId || ""}`)
            .sort()
            .join("|")
        : "",
    [requiredGroups],
  );

  const requestKey =
    enabled && (service || groupsKey) && dateKey?.trim()
      ? `${service?.id || "multi"}:${groupsKey}:${durationMinutes}:${dateKey.trim()}:${lat ?? ""}:${lng ?? ""}:${refreshToken}`
      : "";

  const [slotState, setSlotState] = useState<{
    key: string;
    slots: BookingSlotDef[];
    allSlots: SlotStatusItem[];
    emptyReason: string | null;
  } | null>(null);

  useEffect(() => {
    if (!requestKey || (!service && !groupsKey)) return;

    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 12_000);
    const categoryId = service ? getServiceCategoryId(service) : requiredGroups?.[0]?.categoryId || "";
    const serviceTypeId = service ? String(service.serviceTypeId || "").trim() : "";
    const serviceCategoryId = service ? String(service.serviceCategoryId || "").trim() : "";

    void (async () => {
      try {
        const res = await fetch("/api/slots/available", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({
            categoryId,
            serviceTypeId,
            serviceCategoryId,
            requiredGroups,
            durationMinutes,
            dateKey: dateKey.trim(),
            lat: Number(lat),
            lng: Number(lng),
          }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          slots?: BookingSlotDef[];
          allSlots?: SlotStatusItem[];
          emptyReason?: string | null;
          error?: string;
        };
        if (ctrl.signal.aborted) return;
        if (!res.ok) {
          setSlotState({
            key: requestKey,
            slots: [],
            allSlots: [],
            emptyReason: json.error || "Could not load time slots. Please try again.",
          });
          return;
        }
        setSlotState({
          key: requestKey,
          slots: Array.isArray(json.slots) ? json.slots : [],
          allSlots: Array.isArray(json.allSlots) ? json.allSlots : [],
          emptyReason: json.emptyReason ?? null,
        });
      } catch {
        if (ctrl.signal.aborted) return;
        setSlotState({
          key: requestKey,
          slots: [],
          allSlots: [],
          emptyReason: "Could not load time slots. Please try again.",
        });
      } finally {
        window.clearTimeout(timer);
      }
    })();

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [service, dateKey, lat, lng, durationMinutes, groupsKey, requiredGroups, requestKey]);

  const activeState = requestKey && slotState?.key === requestKey ? slotState : null;
  const availableSlots = activeState ? activeState.slots : [];
  const allSlots = activeState ? activeState.allSlots : [];
  const loading = Boolean(requestKey && !activeState);
  const emptyReason = activeState ? activeState.emptyReason : null;

  return { availableSlots, allSlots, loading, emptyReason };
}
