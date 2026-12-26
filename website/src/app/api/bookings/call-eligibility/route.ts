import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller, requirePartnerBookingAccess } from "@/lib/server/auth";
import { evaluateCallEligibility } from "@/lib/booking/callEligibility";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function GET(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const { searchParams } = new URL(req.url);
    const bookingId = String(searchParams.get("bookingId") || "").trim();
    if (!bookingId) {
      return jsonWithCors(req, { error: "bookingId is required." }, { status: 400 });
    }

    const db = getAdminDb();
    const snap = await db.doc(`bookings/${bookingId}`).get();
    if (!snap.exists) {
      return jsonWithCors(req, { error: "Booking not found." }, { status: 404 });
    }

    const booking = (snap.data() || {}) as Record<string, unknown>;
    if (caller.role !== "admin" && caller.role !== "internal") {
      requirePartnerBookingAccess(caller, booking);
    }

    const eligibility = evaluateCallEligibility(booking, Date.now());
    return jsonWithCors(req, {
      ok: true,
      bookingId,
      ...eligibility,
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not evaluate call eligibility.") },
      { status },
    );
  }
}
