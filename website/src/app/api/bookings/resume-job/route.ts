import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import {
  requireApiCaller,
  requirePartnerBookingAccess,
} from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { sendBookingNotification } from "@/lib/notifications/send";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      resumePartImageUrl?: string;
      notes?: string;
    };

    const bookingId = String(body.bookingId || "").trim();
    const resumePartImageUrl = String(body.resumePartImageUrl || "").trim();
    const notes = String(body.notes || "").trim();

    if (!bookingId) {
      return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });
    }
    if (!resumePartImageUrl || !/^https?:\/\//i.test(resumePartImageUrl)) {
      return jsonWithCors(
        req,
        { error: "Upload a fresh photo showing repaired/replaced parts or work resumption." },
        { status: 400 },
      );
    }

    const db = getAdminDb();
    await assertActivePartnerAccount(db, caller);

    const bookingRef = db.doc(`bookings/${bookingId}`);
    let bookingData: Record<string, unknown> = {};

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(bookingRef);
      if (!snap.exists) {
        throw Object.assign(new Error("Booking not found"), { status: 404 });
      }
      const booking = (snap.data() || {}) as Record<string, unknown>;
      bookingData = booking;
      requirePartnerBookingAccess(caller, booking);

      const st = String(booking.status || "").toLowerCase();
      if (st === "cancelled" || st === "completed") {
        throw Object.assign(new Error(`Cannot resume a ${st} booking.`), { status: 400 });
      }
      if (st !== "paused" && String(booking.lifecycleStatus || "").toUpperCase() !== "JOB_PAUSED") {
        throw Object.assign(new Error("This booking is not currently paused."), { status: 400 });
      }

      const nowIso = new Date().toISOString();
      const history = Array.isArray(booking.pauseHistory)
        ? [...(booking.pauseHistory as Array<Record<string, unknown>>)]
        : [];
      const curPause = booking.currentPause as Record<string, unknown> | undefined;
      let updatedLast = false;

      for (let i = history.length - 1; i >= 0; i -= 1) {
        if (!history[i]?.resumedAt) {
          history[i] = {
            ...history[i],
            resumedAt: nowIso,
            resumePartImageUrl,
            ...(notes ? { resumeNotes: notes } : {}),
            status: "Resumed",
          };
          updatedLast = true;
          break;
        }
      }

      if (!updatedLast && curPause) {
        history.push({
          ...curPause,
          resumedAt: nowIso,
          resumePartImageUrl,
          ...(notes ? { resumeNotes: notes } : {}),
          status: "Resumed",
        });
      }

      tx.update(bookingRef, {
        status: "InProgress",
        lifecycleStatus: LIFECYCLE.WORK_IN_PROGRESS,
        currentPause: FieldValue.delete(),
        pauseRequest: FieldValue.delete(),
        pauseHistory: history,
        lastResumedAt: FieldValue.serverTimestamp(),
        latestResumePhotoUrl: resumePartImageUrl,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    await sendBookingNotification({
      eventType: "job_resumed",
      bookingId,
      customerId: String(bookingData.customerId || ""),
      technicianId: String(bookingData.technicianId || ""),
      serviceName: String(bookingData.serviceName || ""),
      bookingCode: String(bookingData.bookingCode || ""),
      audience: "customer",
      force: true,
    }).catch(() => undefined);

    return jsonWithCors(req, { ok: true });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not resume paused job") },
      { status },
    );
  }
}
