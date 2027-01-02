import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireApiCaller } from "@/lib/server/auth";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Customer-only endpoint returning the active 4-digit Start Job OTP from
 * `bookings/{bookingId}/private/startOtp`. Uses Admin SDK so it works even
 * if client Firestore rules are still propagating or legacy bookings used `userId`.
 */
export async function GET(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const bookingId = String(req.nextUrl.searchParams.get("bookingId") || "").trim();
    if (!bookingId) {
      return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });
    }

    const db = getAdminDb();
    const bookingSnap = await db.doc(`bookings/${bookingId}`).get();
    if (!bookingSnap.exists) {
      return jsonWithCors(req, { error: "Booking not found" }, { status: 404 });
    }

    const booking = (bookingSnap.data() || {}) as Record<string, unknown>;
    const ownerId = String(booking.customerId ?? booking.userId ?? "").trim();
    const isAdmin = caller.role === "admin" || caller.role === "internal";
    if (!isAdmin && (!ownerId || ownerId !== caller.uid)) {
      return jsonWithCors(req, { error: "Not allowed" }, { status: 403 });
    }

    const status = String(booking.status || "").toLowerCase();
    if (
      status === "completed" ||
      status === "cancelled" ||
      status === "visit only" ||
      status === "visit_only" ||
      status === "started" ||
      status === "inprogress" ||
      status === "in_progress"
    ) {
      return jsonWithCors(req, { ok: true, otp: "", otpExpiresAt: null });
    }

    const otpSnap = await db.doc(`bookings/${bookingId}/private/startOtp`).get();
    if (!otpSnap.exists) {
      const legacy = String(
        booking.otp ?? booking.startOtp ?? booking.otpCode ?? "",
      ).replace(/\D/g, "");
      return jsonWithCors(req, {
        ok: true,
        otp: legacy.length === 4 ? legacy : "",
        otpExpiresAt: (booking.otpExpiresAt as string | null) ?? null,
      });
    }

    const d = (otpSnap.data() || {}) as Record<string, unknown>;
    const rawOtp = String(d.otp ?? "").replace(/\D/g, "");
    const expRaw = d.otpExpiresAt;
    let otpExpiresAt: string | null = null;
    if (typeof expRaw === "string") {
      otpExpiresAt = expRaw;
    } else if (typeof expRaw === "number" && Number.isFinite(expRaw)) {
      otpExpiresAt = new Date(expRaw).toISOString();
    } else if (typeof (expRaw as { toDate?: () => Date })?.toDate === "function") {
      otpExpiresAt = (expRaw as { toDate: () => Date }).toDate().toISOString();
    }

    const expMs = otpExpiresAt ? Date.parse(otpExpiresAt) : NaN;
    if (Number.isFinite(expMs) && expMs <= Date.now()) {
      return jsonWithCors(req, { ok: true, otp: "", otpExpiresAt, expired: true });
    }

    return jsonWithCors(req, {
      ok: true,
      otp: rawOtp.length === 4 ? rawOtp : "",
      otpExpiresAt,
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Failed to load start OTP.") },
      { status },
    );
  }
}
