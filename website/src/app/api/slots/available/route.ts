import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import {
  computeDurationSlotsAvailability,
  techMatchesCategory,
  type BusySlotEntry,
  type RequiredCategoryGroup,
} from "@/lib/booking/slot-allocation";
import { normalizeSchedulingSettings } from "@/lib/booking/scheduling";
import type { TechnicianDoc } from "@/lib/booking/types";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Public slot availability endpoint.
 * Returns ONLY computed time slots and availability booleans — never exposes
 * partner PII, coordinates, busySlot bookingIds, or internal reasons.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      categoryId?: string;
      serviceTypeId?: string;
      serviceCategoryId?: string;
      requiredGroups?: RequiredCategoryGroup[];
      durationMinutes?: number;
      dateKey?: string;
      lat?: number;
      lng?: number;
    };

    const dateKey = String(body.dateKey || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      return jsonWithCors(req, { error: "Invalid dateKey" }, { status: 400 });
    }

    const categoryId = String(body.categoryId || "").trim();
    const serviceTypeId = String(body.serviceTypeId || "").trim();
    const serviceCategoryId = String(body.serviceCategoryId || "").trim();
    const requiredGroups = Array.isArray(body.requiredGroups)
      ? body.requiredGroups.slice(0, 20)
      : undefined;
    const durationMinutes =
      Number.isFinite(Number(body.durationMinutes)) && Number(body.durationMinutes) > 0
        ? Math.min(600, Math.round(Number(body.durationMinutes)))
        : 60;
    const userLat = Number(body.lat);
    const userLng = Number(body.lng);

    const targetCatIds = [
      ...new Set([
        ...(categoryId ? [categoryId] : []),
        ...(requiredGroups || []).map((g) => String(g?.categoryId || "").trim()).filter(Boolean),
      ]),
    ];
    if (targetCatIds.length === 0) {
      return jsonWithCors(req, {
        ok: true,
        slots: [],
        allSlots: [],
        emptyReason: "Service category is missing.",
      });
    }

    const db = getAdminDb();
    const [schedSnap, techSnap] = await Promise.all([
      db.doc("settings/scheduling").get(),
      db.collection("technicians").get(),
    ]);

    const scheduling = normalizeSchedulingSettings(
      schedSnap.exists ? (schedSnap.data() as Record<string, unknown>) : undefined,
    );
    const allTechnicians = techSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as object),
    })) as TechnicianDoc[];

    const categoryTechs = allTechnicians.filter((t) =>
      targetCatIds.some((cid) => techMatchesCategory(t as unknown as Record<string, unknown>, cid)),
    );

    const busyByTech: Record<string, BusySlotEntry[]> = {};
    if (categoryTechs.length > 0) {
      const snaps = await Promise.all(
        categoryTechs.map((t) =>
          db
            .collection(`technicians/${t.id}/busySlots`)
            .where("date", "==", dateKey)
            .get(),
        ),
      );
      for (let i = 0; i < categoryTechs.length; i += 1) {
        const tech = categoryTechs[i]!;
        busyByTech[tech.id] = snaps[i]!.docs.map((d) => ({
          id: d.id,
          ...(d.data() as object),
        }));
      }
    }

    const { slots, allSlots, debug } = computeDurationSlotsAvailability({
      categoryId,
      serviceTypeId,
      serviceCategoryId,
      requiredGroups,
      durationMinutes,
      userLat,
      userLng,
      dateKey,
      radiusKm: 0,
      allTechnicians,
      busyByTech,
      scheduling,
    });

    let emptyReason: string | null = null;
    if (slots.length === 0) {
      if (categoryTechs.length === 0) {
        emptyReason = "No partner is currently available for this slot.";
      } else if (allSlots.length > 0 && debug.pastFiltered >= allSlots.length) {
        emptyReason = "All slots for today have passed. Please pick another date.";
      } else {
        emptyReason =
          "No partner is currently available for this duration/date. Try another date.";
      }
    }

    const res = jsonWithCors(req, { ok: true, slots, allSlots, emptyReason });
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not load time slots") },
      { status },
    );
  }
}
