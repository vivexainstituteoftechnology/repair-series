import crypto from "crypto";
import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import {
  requireApiCaller,
  requirePartnerBookingAccess,
} from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import { validatePartnerStartProximity } from "@/lib/booking/locationCheck";
import { sendBookingNotification } from "@/lib/notifications/send";

export const runtime = "nodejs";

const OTP_COOLDOWN_MS = 30_000;
const OTP_TTL_MS = 15 * 60 * 1000;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      partnerLat?: number;
      partnerLng?: number;
    };
    const bookingId = String(body.bookingId || "").trim();
    if (!bookingId) {
      return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });
    }

    const db = getAdminDb();
    await assertActivePartnerAccount(db, caller);

    const bookingRef = db.doc(`bookings/${bookingId}`);
    const snap = await bookingRef.get();
    if (!snap.exists) {
      return jsonWithCors(req, { error: "Booking not found" }, { status: 404 });
    }

    const booking = (snap.data() || {}) as Record<string, unknown>;
    requirePartnerBookingAccess(caller, booking);

    const status = String(booking.status || "").toLowerCase();
    if (status === "completed" || status === "cancelled") {
      return jsonWithCors(
        req,
        { error: `Cannot send start OTP for a ${status} booking.` },
        { status: 400 },
      );
    }

    const proximity = validatePartnerStartProximity({
      caller,
      booking,
      partnerLat: body.partnerLat,
      partnerLng: body.partnerLng,
    });
    if (!proximity.ok) {
      return jsonWithCors(
        req,
        {
          error: proximity.error,
          code: proximity.code,
          ...(proximity.distanceMeters != null
            ? { distanceMeters: proximity.distanceMeters, maxRadiusMeters: 500 }
            : {}),
        },
        { status: proximity.status },
      );
    }

    const lastSentIso = String(booking.otpLastSentAt || "");
    if (lastSentIso) {
      const elapsed = Date.now() - Date.parse(lastSentIso);
      if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < OTP_COOLDOWN_MS) {
        const waitSec = Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000);
        return jsonWithCors(
          req,
          { error: `Please wait ${waitSec}s before resending OTP.` },
          { status: 429 },
        );
      }
    }

    // Reuse valid unexpired OTP if already issued (unless cooldown expired -> fresh OTP)
    const freshOtp = String(crypto.randomInt(1000, 10000));
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const expiresAtIso = new Date(now + OTP_TTL_MS).toISOString();

    await bookingRef.update({
      otp: freshOtp,
      otpGeneratedAt: nowIso,
      otpLastSentAt: nowIso,
      otpExpiresAt: expiresAtIso,
      otpAttemptCount: 0,
      otpLockedUntil: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    await sendBookingNotification({
      eventType: "otp_ready",
      bookingId,
      customerId: String(booking.customerId || ""),
      technicianId: String(booking.technicianId || ""),
      serviceName: String(booking.serviceName || ""),
      bookingCode: String(booking.bookingCode || ""),
      audience: "customer",
      force: true,
    }).catch(() => undefined);

    return jsonWithCors(req, {
      ok: true,
      sent: true,
      cooldownSeconds: Math.round(OTP_COOLDOWN_MS / 1000),
      expiresInMinutes: Math.round(OTP_TTL_MS / 60000),
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not send customer start OTP") },
      { status },
    );
  }
}
