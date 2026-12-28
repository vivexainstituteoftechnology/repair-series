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
import { safePlainOtpEqual, verifySaltedOtpHash } from "@/lib/booking/start-otp";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { sendBookingNotification } from "@/lib/notifications/send";
import {
  checkPartnerOverdueHoldBlock,
  OVERDUE_HOLD_WARNING_MESSAGE,
} from "@/lib/server/holdPolicyCheck";

export const runtime = "nodejs";

const MAX_OTP_ATTEMPTS = 5;
const OTP_LOCK_DURATION_MS = 10 * 60 * 1000;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

function isValidCloudinaryOrHttpsPhoto(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      otp?: string;
      partnerLat?: number;
      partnerLng?: number;
      startPhotoUrl?: string;
    };
    const bookingId = String(body.bookingId || "").trim();
    const otp = String(body.otp || "").replace(/\D/g, "").trim();
    const bodyPhotoUrl = String(body.startPhotoUrl || "").trim();

    if (!bookingId || !otp) {
      return jsonWithCors(req, { error: "Missing bookingId or otp" }, { status: 400 });
    }

    const db = getAdminDb();
    await assertActivePartnerAccount(db, caller);

    const ref = db.doc(`bookings/${bookingId}`);
    const privateOtpRef = db.doc(`bookings/${bookingId}/private/startOtp`);
    const snap = await ref.get();
    if (!snap.exists) {
      return jsonWithCors(req, { error: "Booking not found" }, { status: 404 });
    }

    const b = (snap.data() || {}) as Record<string, unknown>;
    requirePartnerBookingAccess(caller, b);

    const curStatus = String(b.status || "").toLowerCase();
    if (curStatus === "cancelled" || curStatus === "completed" || curStatus === "visit only" || curStatus === "visit_only") {
      return jsonWithCors(
        req,
        { error: `Cannot start a ${curStatus} booking.` },
        { status: 400 },
      );
    }

    // Enforce maximum 48-hour active booking hold policy (server timestamps)
    const partnerIdForHold = String(caller.uid || b.technicianId || "").trim();
    const overdueHold = await checkPartnerOverdueHoldBlock(db, partnerIdForHold, bookingId);
    if (overdueHold) {
      return jsonWithCors(
        req,
        {
          error: OVERDUE_HOLD_WARNING_MESSAGE,
          code: "OVERDUE_HOLD_BLOCK",
          blockingBooking: overdueHold,
        },
        { status: 409 },
      );
    }

    const existingStartPhotoUrl = String(
      (b.startPhoto as { url?: string } | undefined)?.url || "",
    ).trim();
    const resolvedStartPhotoUrl = isValidCloudinaryOrHttpsPhoto(bodyPhotoUrl)
      ? bodyPhotoUrl
      : isValidCloudinaryOrHttpsPhoto(existingStartPhotoUrl)
        ? existingStartPhotoUrl
        : "";
    if (!resolvedStartPhotoUrl) {
      return jsonWithCors(
        req,
        {
          error: "Capture a live job-start photo before verifying OTP and starting the job.",
          code: "START_PHOTO_REQUIRED",
        },
        { status: 400 },
      );
    }

    const proximity = validatePartnerStartProximity({
      caller,
      booking: b,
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

    // Atomic OTP verification, attempt increment, lockout, and start transition
    const txOutcome = await db.runTransaction(async (tx) => {
      const txSnap = await tx.get(ref);
      if (!txSnap.exists) {
        return { kind: "error" as const, status: 404, error: "Booking not found" };
      }
      const txData = (txSnap.data() || {}) as Record<string, unknown>;
      const txStatus = String(txData.status || "").toLowerCase();
      const txLifecycle = String(txData.lifecycleStatus || "").toUpperCase();

      if (txStatus === "cancelled" || txStatus === "completed" || txStatus === "visit only" || txStatus === "visit_only") {
        return { kind: "error" as const, status: 400, error: `Cannot start a ${txStatus} booking.` };
      }

      if (
        txStatus === "inprogress" &&
        !txData.otp &&
        !txData.otpHash &&
        txLifecycle !== "PARTNER_ARRIVED"
      ) {
        return { kind: "already_started" as const };
      }

      const now = Date.now();
      const lockedUntilMs = Date.parse(String(txData.otpLockedUntil || ""));
      if (Number.isFinite(lockedUntilMs) && lockedUntilMs > now) {
        return {
          kind: "error" as const,
          status: 429,
          code: "OTP_LOCKED",
          error: "Too many wrong OTP attempts. Ask Admin for a fallback code or try later.",
        };
      }

      const attempts = Number(txData.otpAttemptCount || 0);
      if (attempts >= MAX_OTP_ATTEMPTS) {
        tx.update(ref, {
          otpLockedUntil: new Date(now + OTP_LOCK_DURATION_MS).toISOString(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        return {
          kind: "error" as const,
          status: 429,
          code: "OTP_ATTEMPTS_EXCEEDED",
          error: "Too many wrong OTP attempts. Try again in 10 minutes or request Admin fallback.",
        };
      }

      const expiresIso = String(txData.otpExpiresAt || "");
      if (expiresIso) {
        const expiresMs = Date.parse(expiresIso);
        if (Number.isFinite(expiresMs) && now > expiresMs) {
          return {
            kind: "error" as const,
            status: 400,
            code: "OTP_EXPIRED",
            error: "This OTP has expired. Tap Resend OTP to generate a fresh code.",
          };
        }
      }

      const hasHash = Boolean(txData.otpHash && txData.otpSalt);
      const legacyPlain = String(txData.otp ?? "").trim();
      if (!hasHash && !legacyPlain) {
        return {
          kind: "error" as const,
          status: 400,
          error: "No active OTP found. Tap Send / Resend OTP first.",
        };
      }

      const matches = hasHash
        ? verifySaltedOtpHash(otp, txData.otpSalt, txData.otpHash)
        : safePlainOtpEqual(legacyPlain, otp);

      if (!matches) {
        const nextAttempts = attempts + 1;
        const patch: Record<string, unknown> = {
          otpAttemptCount: nextAttempts,
          updatedAt: FieldValue.serverTimestamp(),
        };
        if (nextAttempts >= MAX_OTP_ATTEMPTS) {
          patch.otpLockedUntil = new Date(now + OTP_LOCK_DURATION_MS).toISOString();
        }
        tx.update(ref, patch);
        const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
        return {
          kind: "error" as const,
          status: 400,
          code: "INVALID_OTP",
          error:
            remaining > 0
              ? `Invalid OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
              : "Too many invalid OTP attempts. Locked for 10 minutes.",
        };
      }

      tx.update(ref, {
        otp: FieldValue.delete(),
        startOtp: FieldValue.delete(),
        otpHash: FieldValue.delete(),
        otpSalt: FieldValue.delete(),
        otpActive: FieldValue.delete(),
        otpExpiresAt: FieldValue.delete(),
        otpAttemptCount: FieldValue.delete(),
        otpLockedUntil: FieldValue.delete(),
        otpResendCount: FieldValue.delete(),
        otpResendWindowStartAt: FieldValue.delete(),
        status: "InProgress",
        lifecycleStatus: LIFECYCLE.JOB_STARTED,
        startPhoto: {
          url: resolvedStartPhotoUrl,
          capturedAt: new Date().toISOString(),
          source: "live_camera",
        },
        jobStartedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.delete(privateOtpRef);
      return { kind: "started" as const };
    });

    if (txOutcome.kind === "error") {
      return jsonWithCors(
        req,
        { error: txOutcome.error, ...(txOutcome.code ? { code: txOutcome.code } : {}) },
        { status: txOutcome.status },
      );
    }

    if (txOutcome.kind === "already_started") {
      return jsonWithCors(req, { ok: true, alreadyStarted: true });
    }

    await sendBookingNotification({
      eventType: "started",
      bookingId,
      customerId: String(b.customerId || ""),
      technicianId: String(b.technicianId || ""),
      serviceName: String(b.serviceName || ""),
      bookingCode: String(b.bookingCode || ""),
      audience: "customer",
    }).catch(() => undefined);

    return jsonWithCors(req, { ok: true });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not start job") },
      { status },
    );
  }
}
