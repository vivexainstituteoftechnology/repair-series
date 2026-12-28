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
import { createSaltedOtpHash } from "@/lib/booking/start-otp";
import { sendBookingNotification } from "@/lib/notifications/send";

export const runtime = "nodejs";

const OTP_COOLDOWN_MS = 30_000;
const OTP_TTL_MS = 15 * 60 * 1000;
const OTP_LOCK_DURATION_MS = 10 * 60 * 1000;
const MAX_OTP_RESENDS_PER_WINDOW = 5;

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
    const privateOtpRef = db.doc(`bookings/${bookingId}/private/startOtp`);
    const freshOtp = String(crypto.randomInt(1000, 10000));
    const { salt: otpSalt, hash: otpHash } = createSaltedOtpHash(freshOtp);

    let bookingMeta: Record<string, unknown> = {};

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(bookingRef);
      if (!snap.exists) {
        throw Object.assign(new Error("Booking not found"), { status: 404 });
      }

      const booking = (snap.data() || {}) as Record<string, unknown>;
      requirePartnerBookingAccess(caller, booking);
      bookingMeta = booking;

      const status = String(booking.status || "").toLowerCase();
      if (status === "completed" || status === "cancelled" || status === "visit only" || status === "visit_only") {
        throw Object.assign(
          new Error(`Cannot send start OTP for a ${status} booking.`),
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
        throw Object.assign(new Error(proximity.error), {
          status: proximity.status,
          code: proximity.code,
          ...(proximity.distanceMeters != null
            ? { distanceMeters: proximity.distanceMeters, maxRadiusMeters: 500 }
            : {}),
        });
      }

      const now = Date.now();
      const lockedUntilMs = Date.parse(String(booking.otpLockedUntil || ""));
      if (Number.isFinite(lockedUntilMs) && lockedUntilMs > now) {
        const waitMin = Math.max(1, Math.ceil((lockedUntilMs - now) / 60_000));
        throw Object.assign(
          new Error(`Too many wrong OTP attempts. Try again in ${waitMin} min or ask Admin for a fallback code.`),
          { status: 429, code: "OTP_LOCKED" },
        );
      }

      const lastSentIso = String(booking.otpLastSentAt || "");
      if (lastSentIso) {
        const elapsed = now - Date.parse(lastSentIso);
        if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < OTP_COOLDOWN_MS) {
          const waitSec = Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000);
          throw Object.assign(
            new Error(`Please wait ${waitSec}s before resending OTP.`),
            { status: 429, code: "OTP_COOLDOWN" },
          );
        }
      }

      const prevWindowStartMs = Date.parse(String(booking.otpResendWindowStartAt || ""));
      const windowExpired = !Number.isFinite(prevWindowStartMs) || now - prevWindowStartMs > OTP_LOCK_DURATION_MS;
      const resendCount = windowExpired ? 1 : Number(booking.otpResendCount || 0) + 1;
      if (resendCount > MAX_OTP_RESENDS_PER_WINDOW) {
        throw Object.assign(
          new Error("Maximum OTP resend limit reached. Please wait 10 minutes or request Admin fallback."),
          { status: 429, code: "OTP_RESEND_LIMIT" },
        );
      }

      const nowIso = new Date(now).toISOString();
      const expiresAtIso = new Date(now + OTP_TTL_MS).toISOString();

      // Store raw OTP strictly in customer-only subcollection (never readable by partners)
      tx.set(privateOtpRef, {
        otp: freshOtp,
        otpGeneratedAt: nowIso,
        otpExpiresAt: expiresAtIso,
        updatedAt: FieldValue.serverTimestamp(),
      });

      // Keep only salted SHA-256 hash on the partner-readable booking document
      tx.update(bookingRef, {
        otp: FieldValue.delete(),
        startOtp: FieldValue.delete(),
        otpHash,
        otpSalt,
        otpActive: true,
        otpGeneratedAt: nowIso,
        otpLastSentAt: nowIso,
        otpExpiresAt: expiresAtIso,
        otpResendCount: resendCount,
        otpResendWindowStartAt: windowExpired ? nowIso : booking.otpResendWindowStartAt,
        // Reset attempts only when previous OTP was not locked
        otpAttemptCount: windowExpired ? 0 : Number(booking.otpAttemptCount || 0),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    await sendBookingNotification({
      eventType: "otp_ready",
      bookingId,
      customerId: String(bookingMeta.customerId || ""),
      technicianId: String(bookingMeta.technicianId || ""),
      serviceName: String(bookingMeta.serviceName || ""),
      bookingCode: String(bookingMeta.bookingCode || ""),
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
    const code = (err as { code?: string })?.code;
    const distanceMeters = (err as { distanceMeters?: number })?.distanceMeters;
    const maxRadiusMeters = (err as { maxRadiusMeters?: number })?.maxRadiusMeters;
    return jsonWithCors(
      req,
      {
        error: publicErrorMessage(err, "Could not send customer start OTP"),
        ...(code ? { code } : {}),
        ...(distanceMeters != null ? { distanceMeters, maxRadiusMeters } : {}),
      },
      { status },
    );
  }
}
