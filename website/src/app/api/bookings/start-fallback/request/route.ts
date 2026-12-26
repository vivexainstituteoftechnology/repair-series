import crypto from "crypto";
import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller, requirePartnerBookingAccess } from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import { enforceRateLimit } from "@/lib/server/rateLimit";
import { validatePartnerStartProximity } from "@/lib/booking/locationCheck";
import {
  checkPartnerOverdueHoldBlock,
  OVERDUE_HOLD_WARNING_MESSAGE,
} from "@/lib/server/holdPolicyCheck";
import { notifyAdmins, notifyUser } from "@/lib/notifications/admin-notify";

export const runtime = "nodejs";

const MAX_FALLBACK_ATTEMPTS = 5;
const FALLBACK_REQUEST_TTL_MS = 10 * 60 * 1000;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

function safeEqual(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  } catch {
    return false;
  }
}

function extractLast4Phone(raw: unknown): string {
  const digits = String(raw || "").replace(/\D/g, "");
  return digits.length >= 4 ? digits.slice(-4) : "";
}

/**
 * Option A: Secure OTP Fallback — Partner enters last 4 digits of customer's registered phone.
 * NEVER starts the job directly! Validates digits server-side (rate-limited + attempt-capped)
 * and sends a confirmation request to the customer's app. Customer must explicitly confirm.
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const limited = enforceRateLimit(req, {
      bucket: "start_fallback_request",
      limit: 10,
      windowMs: 10 * 60_000,
      suffix: caller.uid,
    });
    if (limited) return limited;

    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      lastFourDigits?: string;
      partnerLat?: number;
      partnerLng?: number;
      startPhotoUrl?: string;
    };

    const bookingId = String(body.bookingId || "").trim();
    const lastFourDigits = String(body.lastFourDigits || "").replace(/\D/g, "").trim();
    const bodyPhotoUrl = String(body.startPhotoUrl || "").trim();

    if (!bookingId || lastFourDigits.length !== 4) {
      return jsonWithCors(
        req,
        { error: "Valid bookingId and exact last 4 digits of customer phone are required." },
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
        { error: `Cannot start a ${curStatus} booking.` },
        { status: 400 },
      );
    }

    // Enforce 48-hour hold policy before requesting fallback start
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

    const existingStartPhotoUrl = String(
      (booking.startPhoto as { url?: string } | undefined)?.url || "",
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
          error: "Capture a live job-start photo before requesting fallback verification.",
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

    const attempts = Number(booking.fallbackAttemptCount || 0);
    if (attempts >= MAX_FALLBACK_ATTEMPTS) {
      return jsonWithCors(
        req,
        {
          error: "Too many failed fallback attempts. Please contact Admin for a single-use verification code.",
          code: "FALLBACK_ATTEMPTS_EXCEEDED",
        },
        { status: 429 },
      );
    }

    // Fetch trusted phone from booking or customer profile (never expose full phone to partner)
    let expectedLast4 = extractLast4Phone(booking.customerPhone);
    const customerId = String(booking.customerId || "").trim();
    if (!expectedLast4 && customerId) {
      const custSnap = await db.doc(`customers/${customerId}`).get();
      if (custSnap.exists) {
        const cd = (custSnap.data() || {}) as Record<string, unknown>;
        expectedLast4 = extractLast4Phone(cd.phone || cd.phoneNumber || cd.mobile);
      }
    }

    if (!expectedLast4) {
      return jsonWithCors(
        req,
        {
          error: "Customer registered phone number is unavailable. Please contact Admin for a single-use code.",
          code: "PHONE_UNAVAILABLE",
        },
        { status: 400 },
      );
    }

    const matched = safeEqual(expectedLast4, lastFourDigits);
    await db.collection(`bookings/${bookingId}/startFallbackLogs`).add({
      bookingId,
      partnerId: caller.uid,
      method: "customer_app_confirmation_request",
      outcome: matched ? "digits_matched_awaiting_customer" : "digits_mismatch",
      createdAt: FieldValue.serverTimestamp(),
    }).catch(() => undefined);

    if (!matched) {
      const nextAttempts = attempts + 1;
      await ref.update({
        fallbackAttemptCount: nextAttempts,
        updatedAt: FieldValue.serverTimestamp(),
      });
      const remaining = Math.max(0, MAX_FALLBACK_ATTEMPTS - nextAttempts);
      return jsonWithCors(
        req,
        {
          error:
            remaining > 0
              ? `Digits do not match the customer's registered phone. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
              : "Too many wrong attempts. Contact Admin for an authorized verification code.",
          code: "FALLBACK_DIGITS_MISMATCH",
        },
        { status: 400 },
      );
    }

    const nowMs = Date.now();
    const requestId = `sfb_${nowMs}_${crypto.randomBytes(4).toString("hex")}`;
    const startFallbackRequest = {
      id: requestId,
      status: "PENDING_CUSTOMER_APPROVAL",
      method: "customer_app_confirmation",
      requestedBy: caller.uid,
      startPhotoUrl: resolvedStartPhotoUrl,
      requestedAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + FALLBACK_REQUEST_TTL_MS).toISOString(),
    };

    await ref.update({
      startFallbackRequest,
      fallbackAttemptCount: attempts + 1,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const serviceName = String(booking.serviceName || "your service");
    const bookingCode = String(booking.bookingCode || bookingId.slice(0, 8).toUpperCase());

    if (customerId) {
      await notifyUser({
        collection: "customers",
        uid: customerId,
        eventType: "start_job_fallback_request",
        type: "booking",
        title: "Confirm Job Start Request",
        body: `Your partner is at your location for ${serviceName} (${bookingCode}) and requested app confirmation to start the job (OTP fallback). Open booking to Approve or Deny.`,
        bookingId,
        link: `/dashboard/bookings/${bookingId}`,
        dedupeKey: `start_fb_req_${requestId}`,
      }).catch(() => undefined);
    }

    await notifyAdmins({
      eventType: "start_job_fallback_request",
      category: "booking",
      title: `OTP Fallback Requested (${bookingCode})`,
      body: `Partner ${caller.uid} requested customer app confirmation to start ${serviceName}.`,
      bookingId,
      customerId,
      technicianId: caller.uid,
      link: "/bookings",
      dedupeKey: `start_fb_admin_${requestId}`,
    }).catch(() => undefined);

    return jsonWithCors(req, {
      ok: true,
      status: "PENDING_CUSTOMER_APPROVAL",
      requestId,
      expiresAt: startFallbackRequest.expiresAt,
      message: "Confirmation request sent to customer's app. Wait for customer approval to start the job.",
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not request OTP fallback verification.") },
      { status },
    );
  }
}
