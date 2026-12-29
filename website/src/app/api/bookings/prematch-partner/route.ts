import { NextRequest } from "next/server";
import { getAdminDbVerified } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors } from "@/lib/api/cors";
import { requireApiCaller } from "@/lib/server/auth";
import {
  fetchTechniciansMatchingCategory,
  isPastDateKey,
  rankPartnersByDistance,
} from "@/lib/booking/slot-allocation";
import { resolveTechnicianWorkingWindowMin } from "@/lib/booking/scheduling";
import {
  buildSlotDocId,
  getSlotIndicesForTimeWindow,
  getWorkingHourSlotIndices,
} from "@/lib/booking/technician-slots";
import {
  countDistinctDailyBookingsFromRows,
  doesBusySlotBlockWindow,
} from "@/lib/server/assignment/busySlots";
import { loadServerSchedulingSettings } from "@/lib/server/assignment/schedulingConfig";
import type { TechnicianDoc } from "@/lib/booking/types";

export const runtime = "nodejs";
export const maxDuration = 15;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Lightweight read-only partner pre-match for checkout.
 * Finds and ranks top eligible available partners for the selected slot
 * WITHOUT writing to bookings or locking busySlots.
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    if (caller.role === "internal") {
      return jsonWithCors(req, { error: "Not allowed" }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      dateKey?: string;
      startMin?: number;
      endMin?: number;
      durationMinutes?: number;
      categoryId?: string;
      serviceTypeId?: string;
      serviceCategoryId?: string;
      userLat?: number;
      userLng?: number;
    };

    const dateKey = String(body.dateKey || "").trim();
    const categoryId = String(body.categoryId || "").trim();
    const userLat = Number(body.userLat);
    const userLng = Number(body.userLng);
    const startMin = Number(body.startMin);
    const rawDuration = Number(body.durationMinutes || 60);
    const durationMinutes =
      Number.isFinite(rawDuration) && rawDuration > 0 ? Math.min(600, Math.round(rawDuration)) : 60;
    const endMin =
      body.endMin != null && Number.isFinite(Number(body.endMin))
        ? Number(body.endMin)
        : startMin + durationMinutes;

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(dateKey) ||
      isPastDateKey(dateKey) ||
      !categoryId ||
      !Number.isFinite(startMin) ||
      !Number.isFinite(endMin) ||
      endMin <= startMin
    ) {
      return jsonWithCors(
        req,
        { ok: true, technicianIds: [], topTechnicianName: null, matchedAtMs: Date.now() },
      );
    }

    const db = await getAdminDbVerified();
    const [techSnap, scheduling] = await Promise.all([
      db.collection("technicians").get(),
      loadServerSchedulingSettings(db),
    ]);

    const technicians = techSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as object),
    })) as TechnicianDoc[];

    const ranked = rankPartnersByDistance(
      fetchTechniciansMatchingCategory(
        technicians,
        categoryId,
        body.serviceTypeId ? String(body.serviceTypeId).trim() : undefined,
        body.serviceCategoryId ? String(body.serviceCategoryId).trim() : undefined,
      ),
      Number.isFinite(userLat) ? userLat : 0,
      Number.isFinite(userLng) ? userLng : 0,
    ).filter((tech) => {
      const win = resolveTechnicianWorkingWindowMin(
        tech as unknown as Record<string, unknown>,
        scheduling.workingHours,
      );
      return startMin >= win.startMin && endMin <= win.endMin;
    });

    if (!ranked.length) {
      return jsonWithCors(req, {
        ok: true,
        technicianIds: [],
        topTechnicianName: null,
        matchedAtMs: Date.now(),
      });
    }

    // Check only top 12 nearest eligible partners in one parallel batch
    const candidates = ranked.slice(0, 12);
    const reserved = getSlotIndicesForTimeWindow(startMin, endMin);
    const dayIndices = [
      ...new Set([
        ...getWorkingHourSlotIndices(
          Math.min(8, scheduling.workingHours.startHour),
          Math.max(20, scheduling.workingHours.endHour),
        ),
        ...reserved,
      ]),
    ];

    const slotSnapsPerTech = await Promise.all(
      candidates.map((tech) =>
        db.getAll(
          ...dayIndices.map((index) =>
            db.doc(`technicians/${tech.id}/busySlots/${buildSlotDocId(dateKey, index)}`),
          ),
        ),
      ),
    );

    const available: TechnicianDoc[] = [];
    for (let i = 0; i < candidates.length; i += 1) {
      const tech = candidates[i]!;
      const snaps = slotSnapsPerTech[i]!;
      const dayRows: Array<Record<string, unknown> | undefined> = [];
      let blocked = false;
      for (const snap of snaps) {
        const row = snap.exists ? (snap.data() as Record<string, unknown>) : undefined;
        dayRows.push(row);
        if (
          doesBusySlotBlockWindow(
            row,
            "__prematch__",
            startMin,
            endMin,
            scheduling.travelBufferMinutes,
            scheduling.travelBufferMinutes,
          )
        ) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      if (
        scheduling.maximumDailyBookings > 0 &&
        countDistinctDailyBookingsFromRows(dayRows, "__prematch__") >=
          scheduling.maximumDailyBookings
      ) {
        continue;
      }
      available.push(tech);
      if (available.length >= 5) break;
    }

    return jsonWithCors(req, {
      ok: true,
      technicianIds: available.map((t) => t.id),
      topTechnicianName: available[0] ? String(available[0].name || "").trim() || null : null,
      matchedAtMs: Date.now(),
    });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { ok: false, error: err instanceof Error ? err.message : "Pre-match failed." },
      { status },
    );
  }
}
