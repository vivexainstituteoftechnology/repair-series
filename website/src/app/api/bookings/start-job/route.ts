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
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { sendBookingNotification } from "@/lib/notifications/send";
import {
  checkPartnerOverdueHoldBlock,
  OVERDUE_HOLD_WARNING_MESSAGE,
} from "@/lib/server/holdPolicyCheck";

export const runtime = "nodejs";

const MAX_OTP_ATTEMPTS = 5;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

function safeOtpEqual(expected: string, provided: string): boolean {
  if (!expected || expected.length !== provided.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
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
    const snap = await ref.get();
    if (!snap.exists) {
      return jsonWithCors(req, { error: "Booking not found" }, { status: 404 });
    }

    const b = (snap.data() || {}) as Record<string, unknown>;
    requirePartnerBookingAccess(caller, b);

    const curStatus = String(b.status || "").toLowerCase();
    const curLifecycle = String(b.lifecycleStatus || "").toUpperCase();
    if (curStatus === "cancelled" || curStatus === "completed") {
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
    const resolvedStartPhotoUrl = /^https?:\/\//i.test(bodyPhotoUrl)
      ? bodyPhotoUrl
      : /^https?:\/\//i.test(existingStartPhotoUrl)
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

    // Duplicate-submission protection if already started and OTP consumed
    if (curStatus === "inprogress" && !b.otp && curLifecycle !== "PARTNER_ARRIVED") {
      return jsonWithCors(req, {
        ok: true,
        alreadyStarted: true,
      });
    }

    const attempts = Number(b.otpAttemptCount || 0);
    if (attempts >= MAX_OTP_ATTEMPTS) {
      return jsonWithCors(
        req,
        {
          error: "Too many wrong OTP attempts. Ask customer or tap Resend OTP for a new code.",
          code: "OTP_ATTEMPTS_EXCEEDED",
        },
        { status: 429 },
      );
    }

    const expiresIso = String(b.otpExpiresAt || "");
    if (expiresIso) {
      const expiresMs = Date.parse(expiresIso);
      if (Number.isFinite(expiresMs) && Date.now() > expiresMs) {
        return jsonWithCors(
          req,
          { error: "This OTP has expired. Tap Resend OTP to generate a fresh code.", code: "OTP_EXPIRED" },
          { status: 400 },
        );
      }
    }

    const expected = String(b.otp ?? "").trim();
    if (!expected) {
      return jsonWithCors(
        req,
        { error: "No active OTP found. Tap Send / Resend OTP first." },
        { status: 400 },
      );
    }

    if (!safeOtpEqual(expected, otp)) {
      const nextAttempts = attempts + 1;
      await ref.update({
        otpAttemptCount: nextAttempts,
        updatedAt: FieldValue.serverTimestamp(),
      });
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
      return jsonWithCors(
        req,
        {
          error:
            remaining > 0
              ? `Invalid OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
              : "Too many invalid OTP attempts. Tap Resend OTP for a new code.",
          code: "INVALID_OTP",
        },
        { status: 400 },
      );
    }

    let started = false;
    await db.runTransaction(async (tx) => {
      const txSnap = await tx.get(ref);
      const txData = (txSnap.data() || {}) as Record<string, unknown>;
      const txExpected = String(txData.otp ?? "").trim();
      if (!txExpected && String(txData.status || "").toLowerCase() === "inprogress") {
        started = true;
        return;
      }
      if (!safeOtpEqual(txExpected, otp)) {
        throw Object.assign(new Error("Invalid or already used OTP"), {
          status: 400,
          code: "INVALID_OTP",
        });
      }

      tx.update(ref, {
        otp: FieldValue.delete(),
        otpExpiresAt: FieldValue.delete(),
        otpAttemptCount: FieldValue.delete(),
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
      started = true;
    });

    await sendBookingNotification({
      eventType: "started",
      bookingId,
      customerId: String(b.customerId || ""),
      technicianId: String(b.technicianId || ""),
      serviceName: String(b.serviceName || ""),
      bookingCode: String(b.bookingCode || ""),
      audience: "customer",
    }).catch(() => undefined);

    return jsonWithCors(req, { ok: started });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not start job") },
      { status },
    );
  }
}
