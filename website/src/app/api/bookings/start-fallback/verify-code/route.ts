import crypto from "crypto";
import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller, requirePartnerBookingAccess } from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import { enforceRateLimit } from "@/lib/server/rateLimit";
import { validatePartnerStartProximity } from "@/lib/booking/locationCheck";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import {
  checkPartnerOverdueHoldBlock,
  OVERDUE_HOLD_WARNING_MESSAGE,
} from "@/lib/server/holdPolicyCheck";
import { sendBookingNotification } from "@/lib/notifications/send";

export const runtime = "nodejs";

const MAX_CODE_ATTEMPTS = 5;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

function safeHashEqual(hexA: string, hexB: string): boolean {
  if (!hexA || hexA.length !== hexB.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(hexA, "hex"), Buffer.from(hexB, "hex"));
  } catch {
    return false;
  }
}

/**
 * Option B: Partner submits the Admin-authorized single-use verification code.
 * Atomically verifies SHA-256 hash, expiration, unused flag, proximity, start photo, and 48h hold policy.
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const limited = enforceRateLimit(req, {
      bucket: "start_fallback_verify_code",
      limit: 10,
      windowMs: 10 * 60_000,
      suffix: caller.uid,
    });
    if (limited) return limited;

    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      code?: string;
      partnerLat?: number;
      partnerLng?: number;
      startPhotoUrl?: string;
    };

    const bookingId = String(body.bookingId || "").trim();
    const code = String(body.code || "").replace(/\D/g, "").trim();
    const bodyPhotoUrl = String(body.startPhotoUrl || "").trim();

    if (!bookingId || code.length !== 6) {
      return jsonWithCors(
        req,
        { error: "Valid bookingId and 6-digit admin verification code are required." },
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
    if (
      curStatus === "cancelled" ||
      curStatus === "canceled" ||
      curStatus === "completed" ||
      curStatus === "visit only" ||
      curStatus === "visit_only"
    ) {
      return jsonWithCors(req, { error: `Cannot start a ${curStatus} booking.` }, { status: 400 });
    }

    const overdue = await checkPartnerOverdueHoldBlock(db, caller.uid, bookingId);
    if (overdue) {
      return jsonWithCors(
        req,
        {
          error: OVERDUE_HOLD_WARNING_MESSAGE,
          code: "OVERDUE_HOLD_BLOCK",
          blockingBooking: overdue,
        },
        { status: 409 },
      );
    }

    const isCloudinaryHttps = (u: string) => {
      try {
        const p = new URL(u);
        return p.protocol === "https:" && p.hostname === "res.cloudinary.com";
      } catch {
        return false;
      }
    };
    const existingStartPhotoUrl = String(
      (booking.startPhoto as { url?: string } | undefined)?.url || "",
    ).trim();
    const resolvedStartPhotoUrl = isCloudinaryHttps(bodyPhotoUrl)
      ? bodyPhotoUrl
      : isCloudinaryHttps(existingStartPhotoUrl)
        ? existingStartPhotoUrl
        : "";
    if (!resolvedStartPhotoUrl) {
      return jsonWithCors(
        req,
        {
          error: "Capture a live job-start photo before verifying the admin code.",
          code: "START_PHOTO_REQUIRED",
        },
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

    const providedHash = crypto.createHash("sha256").update(`${bookingId}:${code}`).digest("hex");

    await db.runTransaction(async (tx) => {
      const txSnap = await tx.get(ref);
      const txData = (txSnap.data() || {}) as Record<string, unknown>;
      const txStatus = String(txData.status || "").toLowerCase();
      if (
        txStatus === "cancelled" ||
        txStatus === "canceled" ||
        txStatus === "completed" ||
        txStatus === "visit only" ||
        txStatus === "visit_only"
      ) {
        throw Object.assign(new Error(`Cannot start a ${txStatus} booking.`), {
          status: 409,
          code: "BOOKING_CLOSED",
        });
      }
      const meta = txData.adminStartFallbackCode as Record<string, unknown> | undefined;
      if (!meta || !meta.codeHash) {
        throw Object.assign(
          new Error("No active admin verification code found for this booking."),
          { status: 400, code: "NO_ADMIN_CODE" },
        );
      }
      if (meta.used === true) {
        throw Object.assign(
          new Error("This verification code has already been used."),
          { status: 400, code: "CODE_ALREADY_USED" },
        );
      }
      const expiresMs = Date.parse(String(meta.expiresAt || ""));
      if (Number.isFinite(expiresMs) && Date.now() > expiresMs) {
        throw Object.assign(
          new Error("This verification code has expired. Request a new one from Admin."),
          { status: 400, code: "CODE_EXPIRED" },
        );
      }
      const attempts = Number(meta.attemptCount || 0);
      if (attempts >= MAX_CODE_ATTEMPTS) {
        throw Object.assign(
          new Error("Too many failed code attempts. Ask Admin to generate a new code."),
          { status: 429, code: "CODE_ATTEMPTS_EXCEEDED" },
        );
      }
      if (!safeHashEqual(String(meta.codeHash), providedHash)) {
        tx.update(ref, {
          adminStartFallbackCode: { ...meta, attemptCount: attempts + 1 },
          updatedAt: FieldValue.serverTimestamp(),
        });
        throw Object.assign(new Error("Invalid admin verification code."), {
          status: 400,
          code: "INVALID_ADMIN_CODE",
        });
      }

      const nowIso = new Date().toISOString();
      tx.update(ref, {
        otp: FieldValue.delete(),
        startOtp: FieldValue.delete(),
        otpHash: FieldValue.delete(),
        otpSalt: FieldValue.delete(),
        otpActive: FieldValue.delete(),
        otpExpiresAt: FieldValue.delete(),
        otpAttemptCount: FieldValue.delete(),
        otpLockedUntil: FieldValue.delete(),
        status: "InProgress",
        lifecycleStatus: LIFECYCLE.JOB_STARTED,
        adminStartFallbackCode: {
          ...meta,
          used: true,
          usedAt: nowIso,
          usedBy: caller.uid,
        },
        startVerification: {
          method: "admin_single_use_code",
          partnerId: caller.uid,
          authorizedBy: String(meta.generatedBy || ""),
          verifiedAt: nowIso,
        },
        startPhoto: {
          url: resolvedStartPhotoUrl,
          capturedAt: nowIso,
          source: "live_camera",
        },
        jobStartedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.delete(db.doc(`bookings/${bookingId}/private/startOtp`));
    });

    await db.collection(`bookings/${bookingId}/startFallbackLogs`).add({
      bookingId,
      partnerId: caller.uid,
      method: "admin_single_use_code",
      outcome: "verified_and_started",
      createdAt: FieldValue.serverTimestamp(),
    }).catch(() => undefined);

    await sendBookingNotification({
      eventType: "started",
      bookingId,
      customerId: String(booking.customerId || ""),
      technicianId: String(booking.technicianId || ""),
      serviceName: String(booking.serviceName || ""),
      bookingCode: String(booking.bookingCode || ""),
      audience: "customer",
    }).catch(() => undefined);

    return jsonWithCors(req, { ok: true, method: "admin_single_use_code" });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    const code = (err as { code?: string })?.code;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not verify admin code."), code },
      { status },
    );
  }
}
