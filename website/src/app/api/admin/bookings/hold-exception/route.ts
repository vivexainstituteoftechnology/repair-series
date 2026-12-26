import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireAdminOrInternal, requireApiCaller } from "@/lib/server/auth";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Admin-authorized exception for the 48-hour active booking hold policy.
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    requireAdminOrInternal(caller);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      extendHours?: number;
      reason?: string;
    };

    const bookingId = String(body.bookingId || "").trim();
    const extendHours = Math.max(1, Math.min(168, Math.round(Number(body.extendHours || 24))));
    const reason = String(body.reason || "Admin-approved hold extension").trim();

    if (!bookingId) {
      return jsonWithCors(req, { error: "bookingId is required." }, { status: 400 });
    }

    const db = getAdminDb();
    const ref = db.doc(`bookings/${bookingId}`);
    const snap = await ref.get();
    if (!snap.exists) {
      return jsonWithCors(req, { error: "Booking not found." }, { status: 404 });
    }

    const untilIso = new Date(Date.now() + extendHours * 60 * 60 * 1000).toISOString();
    await ref.update({
      holdPolicyExceptionUntil: untilIso,
      holdPolicyExceptionBy: caller.uid,
      holdPolicyExceptionReason: reason,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return jsonWithCors(req, {
      ok: true,
      bookingId,
      holdPolicyExceptionUntil: untilIso,
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not grant hold policy exception.") },
      { status },
    );
  }
}
