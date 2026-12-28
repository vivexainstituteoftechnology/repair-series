import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { callerOwnsBooking, requireApiCaller } from "@/lib/server/auth";
import { LIFECYCLE } from "@/lib/booking/lifecycle";
import { sendBookingNotification } from "@/lib/notifications/send";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Customer explicitly approves or denies a partner's OTP fallback job-start request.
 * Only after customer approval does the backend start the job.
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      decision?: "approve" | "deny";
    };

    const bookingId = String(body.bookingId || "").trim();
    const decision = String(body.decision || "").toLowerCase();

    if (!bookingId || (decision !== "approve" && decision !== "deny")) {
      return jsonWithCors(
        req,
        { error: "bookingId and decision ('approve' or 'deny') are required." },
        { status: 400 },
      );
    }

    const db = getAdminDb();
    const ref = db.doc(`bookings/${bookingId}`);

    let bookingData: Record<string, unknown> = {};
    let alreadyHandled = false;

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) {
        throw Object.assign(new Error("Booking not found."), { status: 404 });
      }
      const booking = (snap.data() || {}) as Record<string, unknown>;
      bookingData = booking;

      if (
        caller.role !== "admin" &&
        caller.role !== "internal" &&
        !callerOwnsBooking(caller, booking)
      ) {
        throw Object.assign(new Error("Only the customer can respond to this request."), {
          status: 403,
        });
      }

      const fbReq = booking.startFallbackRequest as Record<string, unknown> | undefined;
      if (!fbReq || typeof fbReq !== "object") {
        throw Object.assign(new Error("No active OTP fallback request found."), { status: 400 });
      }

      const reqStatus = String(fbReq.status || "").toUpperCase();
      if (reqStatus === "APPROVED" || reqStatus === "DENIED") {
        alreadyHandled = true;
        return;
      }

      const expiresAtMs = Date.parse(String(fbReq.expiresAt || ""));
      if (decision === "approve" && Number.isFinite(expiresAtMs) && Date.now() > expiresAtMs) {
        tx.update(ref, {
          startFallbackRequest: {
            ...fbReq,
            status: "EXPIRED",
            respondedAt: new Date().toISOString(),
          },
          updatedAt: FieldValue.serverTimestamp(),
        });
        throw Object.assign(
          new Error("This fallback request has expired. Please ask the partner to resend."),
          { status: 400, code: "REQUEST_EXPIRED" },
        );
      }

      const nowIso = new Date().toISOString();
      if (decision === "deny") {
        tx.update(ref, {
          startFallbackRequest: {
            ...fbReq,
            status: "DENIED",
            respondedAt: nowIso,
            respondedBy: caller.uid,
          },
          updatedAt: FieldValue.serverTimestamp(),
        });
        return;
      }

      const curStatus = String(booking.status || "").toLowerCase();
      if (
        curStatus === "cancelled" ||
        curStatus === "canceled" ||
        curStatus === "completed" ||
        curStatus === "visit only" ||
        curStatus === "visit_only"
      ) {
        throw Object.assign(
          new Error(`Cannot respond to fallback request on a ${booking.status} booking.`),
          { status: 409, code: "BOOKING_CLOSED" },
        );
      }

      const startPhotoUrl = String(
        fbReq.startPhotoUrl || (booking.startPhoto as { url?: string } | undefined)?.url || "",
      ).trim();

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
        startFallbackRequest: {
          ...fbReq,
          status: "APPROVED",
          respondedAt: nowIso,
          respondedBy: caller.uid,
        },
        startVerification: {
          method: "customer_app_confirmation",
          partnerId: String(fbReq.requestedBy || booking.technicianId || ""),
          customerConfirmedBy: caller.uid,
          verifiedAt: nowIso,
        },
        ...(startPhotoUrl
          ? {
              startPhoto: {
                url: startPhotoUrl,
                capturedAt: nowIso,
                source: "live_camera",
              },
            }
          : {}),
        jobStartedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.delete(db.doc(`bookings/${bookingId}/private/startOtp`));
    });

    if (!alreadyHandled) {
      await db.collection(`bookings/${bookingId}/startFallbackLogs`).add({
        bookingId,
        partnerId: String(bookingData.technicianId || ""),
        customerId: caller.uid,
        method: "customer_app_confirmation",
        outcome: decision === "approve" ? "approved_and_started" : "denied_by_customer",
        createdAt: FieldValue.serverTimestamp(),
      }).catch(() => undefined);

      if (decision === "approve") {
        await sendBookingNotification({
          eventType: "started",
          bookingId,
          customerId: String(bookingData.customerId || ""),
          technicianId: String(bookingData.technicianId || ""),
          serviceName: String(bookingData.serviceName || ""),
          bookingCode: String(bookingData.bookingCode || ""),
          audience: "both",
        }).catch(() => undefined);
      }
    }

    return jsonWithCors(req, {
      ok: true,
      decision,
      alreadyHandled,
      started: decision === "approve",
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not process fallback confirmation.") },
      { status },
    );
  }
}
