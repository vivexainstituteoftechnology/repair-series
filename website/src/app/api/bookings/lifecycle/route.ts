import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller, requirePartnerBookingAccess } from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { sendBookingNotification } from "@/lib/notifications/send";

export const runtime = "nodejs";

const ALLOWED_LIFECYCLE_UPDATES = new Set<string>([
  LIFECYCLE.PARTNER_ON_THE_WAY,
  LIFECYCLE.PARTNER_ARRIVED,
]);

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      lifecycleStatus?: string;
    };

    const bookingId = String(body.bookingId || "").trim();
    const lifecycleStatus = String(body.lifecycleStatus || "")
      .trim()
      .toUpperCase();

    if (!bookingId || !ALLOWED_LIFECYCLE_UPDATES.has(lifecycleStatus)) {
      return jsonWithCors(
        req,
        { error: "Valid bookingId and lifecycleStatus are required." },
        { status: 400 },
      );
    }

    const db = getAdminDb();
    await assertActivePartnerAccount(db, caller);

    const ref = db.doc(`bookings/${bookingId}`);
    const snap = await ref.get();
    if (!snap.exists) {
      return jsonWithCors(req, { error: "Booking not found." }, { status: 404 });
    }

    const booking = (snap.data() || {}) as Record<string, unknown>;
    requirePartnerBookingAccess(caller, booking);

    const curStatus = String(booking.status || "").toLowerCase();
    if (curStatus === "cancelled" || curStatus === "completed") {
      return jsonWithCors(
        req,
        { error: `Cannot update a ${curStatus} booking.` },
        { status: 400 },
      );
    }

    const curLifecycle = String(booking.lifecycleStatus || "").toUpperCase();
    if (curLifecycle === lifecycleStatus) {
      return jsonWithCors(req, {
        ok: true,
        alreadyUpdated: true,
        lifecycleStatus,
      });
    }

    const updates: Record<string, unknown> = {
      lifecycleStatus,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (lifecycleStatus === LIFECYCLE.PARTNER_ON_THE_WAY && !booking.onTheWayAt) {
      updates.onTheWayAt = FieldValue.serverTimestamp();
    } else if (lifecycleStatus === LIFECYCLE.PARTNER_ARRIVED && !booking.arrivedAt) {
      updates.arrivedAt = FieldValue.serverTimestamp();
    }

    await ref.update(updates);

    if (lifecycleStatus === LIFECYCLE.PARTNER_ON_THE_WAY) {
      await sendBookingNotification({
        eventType: "arriving",
        bookingId,
        customerId: String(booking.customerId || ""),
        technicianId: String(booking.technicianId || ""),
        serviceName: String(booking.serviceName || ""),
        bookingCode: String(booking.bookingCode || ""),
        audience: "customer",
        force: true,
      }).catch(() => undefined);
    }

    return jsonWithCors(req, {
      ok: true,
      bookingId,
      lifecycleStatus,
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Failed to update booking lifecycle status.") },
      { status },
    );
  }
}
