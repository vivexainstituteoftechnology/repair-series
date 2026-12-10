"use client";

import { collection, doc, onSnapshot } from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import type { BookingSlotDef } from "@/lib/booking/slots";
import {
  normalizeSchedulingSettings,
  type SchedulingSettings,
} from "@/lib/booking/scheduling";
import {
  computeDurationSlotsAvailability,
  techMatchesCategory,
  type BusySlotEntry,
  type RequiredCategoryGroup,
  type SlotStatusItem,
  type SlotVisibilityDebug,
} from "@/lib/booking/slot-allocation";
import { getServiceCategoryId, loadTechnicians } from "@/lib/booking/slot-availability";
import type { ServiceDoc } from "@/lib/booking/types";
import { getDb } from "@/lib/firebase/firestore";

const DEV = process.env.NODE_ENV !== "production";

function logSlotDebug(debug: SlotVisibilityDebug) {
  if (!DEV) return;
  console.info("[slots]", {
    date: debug.dateKey,
    category: debug.categoryId,
    categoryMatch: debug.categoryMatchCount,
    eligiblePartners: debug.eligibleCount,
    hiddenPast: debug.pastFiltered,
    hiddenAllBusy: debug.fullyBusy,
    visible: debug.visibleCount,
  });
}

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
  const db = useMemo(() => getDb(), []);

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
    enabled && db && (service || groupsKey) && dateKey?.trim()
      ? `${service?.id || "multi"}:${groupsKey}:${durationMinutes}:${dateKey.trim()}:${lat ?? ""}:${lng ?? ""}:${refreshToken}`
      : "";

  const [slotState, setSlotState] = useState<{
    key: string;
    slots: BookingSlotDef[];
    allSlots: SlotStatusItem[];
    emptyReason: string | null;
  } | null>(null);

  useEffect(() => {
    if (!requestKey || !db || (!service && !groupsKey)) {
      return;
    }

    let cancelled = false;
    const unsubs: Array<() => void> = [];

    let allTechnicians: Awaited<ReturnType<typeof loadTechnicians>> = [];
    const busyByTech: Record<string, BusySlotEntry[]> = {};
    let scheduling: SchedulingSettings = normalizeSchedulingSettings(undefined);
    const categoryId = service ? getServiceCategoryId(service) : requiredGroups?.[0]?.categoryId || "";
    const serviceTypeId = service ? String(service.serviceTypeId || "").trim() : "";
    const serviceCategoryId = service ? String(service.serviceCategoryId || "").trim() : "";

    const recompute = () => {
      if (cancelled) return;
      const { slots, allSlots, debug } = computeDurationSlotsAvailability({
        categoryId,
        serviceTypeId,
        serviceCategoryId,
        requiredGroups,
        durationMinutes,
        userLat: Number(lat),
        userLng: Number(lng),
        dateKey: dateKey.trim(),
        radiusKm: 0,
        allTechnicians,
        busyByTech,
        scheduling,
      });
      logSlotDebug(debug);
      let nextReason: string | null = null;
      if (slots.length === 0) {
        if (!categoryId && !groupsKey) {
          nextReason = "Service category is missing.";
        } else if (allSlots.length > 0 && debug.pastFiltered >= allSlots.length) {
          nextReason = "All slots for today have passed. Please pick another date.";
        } else {
          nextReason = "No partner is currently available for this duration/date. Try another date.";
        }
      }
      setSlotState({
        key: requestKey,
        slots,
        allSlots,
        emptyReason: nextReason,
      });
    };

    unsubs.push(
      onSnapshot(
        doc(db, "settings", "scheduling"),
        (snap) => {
          scheduling = normalizeSchedulingSettings(
            snap.exists() ? (snap.data() as Record<string, unknown>) : undefined,
          );
          if (allTechnicians.length > 0) {
            recompute();
          }
        },
        () => {
          scheduling = normalizeSchedulingSettings(undefined);
        },
      ),
    );

    (async () => {
      try {
        allTechnicians = await loadTechnicians(db);
        if (cancelled) return;

        const targetCatIds = [
          ...new Set([
            ...(categoryId ? [categoryId] : []),
            ...(requiredGroups || []).map((g) => g.categoryId).filter(Boolean),
          ]),
        ];

        if (targetCatIds.length === 0) {
          setSlotState({
            key: requestKey,
            slots: [],
            allSlots: [],
            emptyReason: "Service category is missing.",
          });
          return;
        }

        const categoryTechs = allTechnicians.filter((t) =>
          targetCatIds.some((cid) => techMatchesCategory(t as Record<string, unknown>, cid)),
        );

        if (categoryTechs.length === 0) {
          const { allSlots } = computeDurationSlotsAvailability({
            categoryId,
            serviceTypeId,
            serviceCategoryId,
            requiredGroups,
            durationMinutes,
            userLat: Number(lat),
            userLng: Number(lng),
            dateKey: dateKey.trim(),
            radiusKm: 0,
            allTechnicians: [],
            busyByTech: {},
          });
          setSlotState({
            key: requestKey,
            slots: [],
            allSlots,
            emptyReason: "No partner is currently available for this slot.",
          });
          return;
        }

        for (const tech of categoryTechs) {
          unsubs.push(
            onSnapshot(
              collection(db, "technicians", tech.id, "busySlots"),
              (snap) => {
                busyByTech[tech.id] = snap.docs.map((d) => ({
                  id: d.id,
                  ...(d.data() as object),
                }));
                recompute();
              },
              (err) => {
                if (DEV) console.warn("[slots] busySlots listener error", tech.id, err);
              },
            ),
          );
        }

        recompute();
      } catch (e) {
        if (!cancelled) {
          if (DEV) console.error("[slots] load error", e);
          setSlotState({
            key: requestKey,
            slots: [],
            allSlots: [],
            emptyReason: "Could not load time slots. Please try again.",
          });
        }
      }
    })();

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [db, service, dateKey, lat, lng, durationMinutes, groupsKey, requiredGroups, requestKey]);

  const activeState = requestKey && slotState?.key === requestKey ? slotState : null;
  const availableSlots = activeState ? activeState.slots : [];
  const allSlots = activeState ? activeState.allSlots : [];
  const loading = Boolean(requestKey && !activeState);
  const emptyReason = activeState ? activeState.emptyReason : null;

  return { availableSlots, allSlots, loading, emptyReason };
}
