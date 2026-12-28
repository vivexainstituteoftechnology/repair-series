import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller, requirePartnerBookingAccess } from "@/lib/server/auth";
import { evaluateCallEligibility } from "@/lib/booking/callEligibility";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Unified server-authoritative call eligibility endpoint for BOTH customer and partner.
 * - Fails closed when booking is completed, visit-only, cancelled, missing start time,
 *   or earlier than 20 minutes before scheduled start time (IST server time).
 * - NEVER returns counterparty raw phone number when eligible === false.
 * - Returns { phone } ONLY when eligible === true.
 */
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
    const bookingCustomerId = String(booking.customerId || "").trim();
    const isCustomerCaller = Boolean(bookingCustomerId && bookingCustomerId === caller.uid);
    const isAdminOrInternal = caller.role === "admin" || caller.role === "internal";

    if (!isAdminOrInternal && !isCustomerCaller) {
      requirePartnerBookingAccess(caller, booking);
    }

    const eligibility = evaluateCallEligibility(booking, Date.now());

    // Strictly withhold counterparty phone number whenever calling is locked
    if (!eligibility.eligible) {
      const lockedRes = jsonWithCors(req, {
        ok: true,
        bookingId,
        eligible: false,
        reason: eligibility.reason,
        scheduledStartMs: eligibility.scheduledStartMs,
        unlockAtMs: eligibility.unlockAtMs,
        unlockAtLabel: eligibility.unlockAtLabel,
        serverNowMs: eligibility.serverNowMs,
        msUntilUnlock: eligibility.msUntilUnlock,
      });
      lockedRes.headers.set("Cache-Control", "no-store");
      return lockedRes;
    }

    let phone = "";
    if (isCustomerCaller) {
      const techId = String(
        booking.technicianId || booking.assignedTechnicianId || booking.techId || "",
      ).trim();
      if (techId) {
        const techSnap = await db.doc(`technicians/${techId}`).get().catch(() => null);
        const techData = (techSnap?.data() || {}) as Record<string, unknown>;
        phone = String(
          techData.phone || techData.mobile || techData.contactNumber || "",
        ).trim();
      }
      if (!phone) {
        phone = String(booking.technicianPhone || booking.primaryTechnicianPhone || "").trim();
      }
    } else {
      phone = String(booking.customerPhone || booking.phone || "").trim();
      if (!phone && bookingCustomerId) {
        const custSnap = await db.doc(`customers/${bookingCustomerId}`).get().catch(() => null);
        const custData = (custSnap?.data() || {}) as Record<string, unknown>;
        phone = String(custData.phone || custData.mobile || "").trim();
      }
    }

    const res = jsonWithCors(req, {
      ok: true,
      bookingId,
      ...eligibility,
      ...(phone ? { phone } : {}),
    });
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not evaluate call eligibility.") },
      { status },
    );
  }
}
