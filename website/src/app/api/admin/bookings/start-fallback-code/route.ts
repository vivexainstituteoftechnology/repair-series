import crypto from "crypto";
import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireAdminOrInternal, requireApiCaller } from "@/lib/server/auth";

export const runtime = "nodejs";

const CODE_TTL_MS = 15 * 60 * 1000;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Option B: Admin generates a cryptographically secure, booking-scoped,
 * single-use, expiring verification code for OTP fallback.
 * Only the SHA-256 hash is persisted in Firestore; the raw code is returned once to Admin.
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    requireAdminOrInternal(caller);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
    };
    const bookingId = String(body.bookingId || "").trim();
    if (!bookingId) {
      return jsonWithCors(req, { error: "bookingId is required." }, { status: 400 });
    }

    const db = getAdminDb();
    const ref = db.doc(`bookings/${bookingId}`);
    const snap = await ref.get();
    if (!snap.exists) {
      return jsonWithCors(req, { error: "Booking not found." }, { status: 404 });
    }

    const booking = (snap.data() || {}) as Record<string, unknown>;
    const status = String(booking.status || "").toLowerCase();
    if (status === "completed" || status === "cancelled") {
      return jsonWithCors(
        req,
        { error: `Cannot generate fallback code for a ${status} booking.` },
        { status: 400 },
      );
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = crypto.createHash("sha256").update(`${bookingId}:${code}`).digest("hex");
    const nowMs = Date.now();
    const expiresAt = new Date(nowMs + CODE_TTL_MS).toISOString();

    await ref.update({
      adminStartFallbackCode: {
        codeHash,
        bookingId,
        generatedBy: caller.uid,
        generatedAt: new Date(nowMs).toISOString(),
        expiresAt,
        used: false,
        attemptCount: 0,
      },
      updatedAt: FieldValue.serverTimestamp(),
    });

    await db.collection(`bookings/${bookingId}/startFallbackLogs`).add({
      bookingId,
      adminId: caller.uid,
      partnerId: String(booking.technicianId || ""),
      method: "admin_single_use_code",
      outcome: "code_generated",
      expiresAt,
      createdAt: FieldValue.serverTimestamp(),
    }).catch(() => undefined);

    return jsonWithCors(req, {
      ok: true,
      bookingId,
      code,
      expiresAt,
      singleUse: true,
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not generate admin fallback code.") },
      { status },
    );
  }
}
