import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import {
  BOOKING_SLOT_COUNT,
  buildSlotDocId,
  getIndiaDateKeyForDate,
  scheduledAtFromSlot,
  slotStartHourFromIndex,
} from "@/lib/booking/technician-slots";

export const runtime = "nodejs";

const ANNUAL_BREAK_DAYS_QUOTA = 75;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

function isValidDateKey(dateKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function isSlotPastIst(dateKey: string, slotIndex: number, nowMs = Date.now()): boolean {
  const todayIndia = getIndiaDateKeyForDate(new Date(nowMs));
  if (dateKey < todayIndia) return true;
  if (dateKey > todayIndia) return false;
  const startHour = slotStartHourFromIndex(slotIndex);
  const slotStart = scheduledAtFromSlot(dateKey, startHour);
  return slotStart.getTime() <= nowMs;
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      action?: "toggle" | "break";
      partnerId?: string;
      dateKey?: string;
      slotIndex?: number;
      makeAvailable?: boolean;
      startDateKey?: string;
      endDateKey?: string;
      reason?: string;
    };

    const db = getAdminDb();
    const targetPartnerId = String(body.partnerId || "").trim() || caller.uid;
    if (
      caller.role !== "admin" &&
      caller.role !== "internal" &&
      targetPartnerId !== caller.uid
    ) {
      return jsonWithCors(
        req,
        { error: "Not allowed to modify another partner's calendar." },
        { status: 403 },
      );
    }

    if (caller.role !== "admin" && caller.role !== "internal") {
      await assertActivePartnerAccount(db, caller);
    }

    const action = body.action || "toggle";
    const nowMs = Date.now();
    const todayIndia = getIndiaDateKeyForDate(new Date(nowMs));

    if (action === "toggle") {
      const dateKey = String(body.dateKey || "").trim();
      const slotIndex = Number(body.slotIndex);
      const makeAvailable = Boolean(body.makeAvailable);

      if (
        !isValidDateKey(dateKey) ||
        !Number.isInteger(slotIndex) ||
        slotIndex < 1 ||
        slotIndex > BOOKING_SLOT_COUNT
      ) {
        return jsonWithCors(
          req,
          { error: `Valid YYYY-MM-DD dateKey and slotIndex (1-${BOOKING_SLOT_COUNT}) are required.` },
          { status: 400 },
        );
      }

      if (isSlotPastIst(dateKey, slotIndex, nowMs)) {
        return jsonWithCors(
          req,
          {
            error: "Past date/time slots cannot be modified.",
            code: "PAST_SLOT_LOCKED",
          },
          { status: 400 },
        );
      }

      const docId = buildSlotDocId(dateKey, slotIndex);
      const slotRef = db.doc(`technicians/${targetPartnerId}/busySlots/${docId}`);
      const existing = await slotRef.get();
      const existingData = (existing.data() || {}) as Record<string, unknown>;
      const hasBookedWindows =
        Array.isArray(existingData.bookedWindows) && existingData.bookedWindows.length > 0;
      if (existing.exists && (String(existingData.bookingId || "").trim() || hasBookedWindows)) {
        return jsonWithCors(
          req,
          {
            error: "This hour already has an assigned customer booking and cannot be changed.",
            code: "SLOT_BOOKED",
          },
          { status: 409 },
        );
      }

      if (makeAvailable) {
        if (existing.exists) {
          await slotRef.delete();
        }
        return jsonWithCors(req, { ok: true, dateKey, slotIndex, makeAvailable: true });
      }

      await slotRef.set({
        date: dateKey,
        slotIndex,
        status: "busy",
        source: "partner_calendar",
        ...(body.reason ? { reason: String(body.reason).trim().slice(0, 120) } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });

      return jsonWithCors(req, { ok: true, dateKey, slotIndex, makeAvailable: false });
    }

    if (action === "break") {
      const startDateKey = String(body.startDateKey || "").trim();
      const endDateKey = String(body.endDateKey || "").trim();
      const reason = String(body.reason || "Scheduled Break").trim().slice(0, 140);

      if (!isValidDateKey(startDateKey) || !isValidDateKey(endDateKey) || endDateKey < startDateKey) {
        return jsonWithCors(req, { error: "Select a valid date range." }, { status: 400 });
      }
      if (startDateKey < todayIndia || endDateKey < todayIndia) {
        return jsonWithCors(
          req,
          {
            error: "Breaks cannot be applied to past dates.",
            code: "PAST_SLOT_LOCKED",
          },
          { status: 400 },
        );
      }

      const [sy, sm, sd] = startDateKey.split("-").map(Number);
      const [ey, em, ed] = endDateKey.split("-").map(Number);
      const startUtc = Date.UTC(sy, sm - 1, sd);
      const endUtc = Date.UTC(ey, em - 1, ed);
      const dayDiff = Math.round((endUtc - startUtc) / 86400_000) + 1;
      if (dayDiff > 14) {
        return jsonWithCors(
          req,
          { error: "You can apply up to 14 consecutive break days at once." },
          { status: 400 },
        );
      }

      const techRef = db.doc(`technicians/${targetPartnerId}`);
      const techSnap = await techRef.get();
      const techData = (techSnap.data() || {}) as Record<string, unknown>;
      const rawByYear =
        techData.breakDatesByYear && typeof techData.breakDatesByYear === "object"
          ? (techData.breakDatesByYear as Record<string, unknown>)
          : {};
      const breakDatesByYear: Record<string, string[]> = {};
      for (const [yr, list] of Object.entries(rawByYear)) {
        if (Array.isArray(list)) {
          breakDatesByYear[yr] = Array.from(
            new Set(list.map((v) => String(v || "").trim()).filter((v) => /^\d{4}-\d{2}-\d{2}$/.test(v))),
          ).sort();
        }
      }

      const batch = db.batch();
      let skippedBookedSlots = 0;
      let skippedPastSlots = 0;
      let writtenSlots = 0;
      const markedDateKeys: string[] = [];

      for (let i = 0; i < dayDiff; i += 1) {
        const dt = new Date(startUtc + i * 86400_000);
        const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(
          dt.getUTCDate(),
        ).padStart(2, "0")}`;
        const yearKey = key.slice(0, 4);
        const yearSet = new Set(breakDatesByYear[yearKey] || []);
        const alreadyCounted = yearSet.has(key);
        const projectedCount = alreadyCounted ? yearSet.size : yearSet.size + 1;
        const exemptFromRank = projectedCount <= ANNUAL_BREAK_DAYS_QUOTA;
        let wroteAnyForDay = false;

        for (let slotIndex = 1; slotIndex <= BOOKING_SLOT_COUNT; slotIndex += 1) {
          if (isSlotPastIst(key, slotIndex, nowMs)) {
            skippedPastSlots += 1;
            continue;
          }
          const docId = buildSlotDocId(key, slotIndex);
          const slotRef = db.doc(`technicians/${targetPartnerId}/busySlots/${docId}`);
          const snap = await slotRef.get();
          const data = (snap.data() || {}) as Record<string, unknown>;
          const hasBookedWindows =
            Array.isArray(data.bookedWindows) && data.bookedWindows.length > 0;
          if (snap.exists && (String(data.bookingId || "").trim() || hasBookedWindows)) {
            skippedBookedSlots += 1;
            continue;
          }
          batch.set(slotRef, {
            date: key,
            slotIndex,
            status: "busy",
            source: "partner_break",
            reason,
            exemptFromRank,
            breakYear: yearKey,
            updatedAt: FieldValue.serverTimestamp(),
          });
          writtenSlots += 1;
          wroteAnyForDay = true;
        }

        if (wroteAnyForDay) {
          yearSet.add(key);
          breakDatesByYear[yearKey] = Array.from(yearSet).sort();
          markedDateKeys.push(key);
        }
      }

      if (writtenSlots === 0 && skippedPastSlots > 0) {
        return jsonWithCors(
          req,
          {
            error: "No future slots are available in the selected range.",
            code: "PAST_SLOT_LOCKED",
          },
          { status: 400 },
        );
      }

      const currentYear = todayIndia.slice(0, 4);
      const breakDaysUsedThisYear = (breakDatesByYear[currentYear] || []).length;
      const breakDaysRemainingThisYear = Math.max(0, ANNUAL_BREAK_DAYS_QUOTA - breakDaysUsedThisYear);

      if (markedDateKeys.length > 0) {
        batch.set(
          techRef,
          {
            breakDatesByYear,
            breakDaysYear: currentYear,
            breakDaysUsedThisYear,
            breakDaysQuota: ANNUAL_BREAK_DAYS_QUOTA,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }

      await batch.commit();
      return jsonWithCors(req, {
        ok: true,
        daysMarked: markedDateKeys.length || dayDiff,
        writtenSlots,
        skippedBookedSlots,
        skippedPastSlots,
        breakDaysUsedThisYear,
        breakDaysRemainingThisYear,
        breakDaysQuota: ANNUAL_BREAK_DAYS_QUOTA,
      });
    }

    return jsonWithCors(req, { error: "Unsupported calendar action." }, { status: 400 });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Failed to update calendar slots.") },
      { status },
    );
  }
}
