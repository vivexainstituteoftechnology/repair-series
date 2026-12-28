import { FieldValue } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { assertAssignedWallPanelEmployee } from "@/lib/wall-panel/access";
import { assertWallPanelTransition } from "@/lib/wall-panel/status";
import {
  WALL_PANEL_MAX_OTP_ATTEMPTS,
  WALL_PANEL_OTP_LOCK_MS,
  verifyWallPanelOtpMatch,
} from "@/lib/wall-panel/otp";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as { bookingId?: string; otp?: string };
    const bookingId = String(body.bookingId || "").trim();
    if (!bookingId) return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });

    const db = getAdminDb();
    const bookingRef = db.doc(`wallPanelBookings/${bookingId}`);
    const privateOtpRef = db.doc(`wallPanelBookings/${bookingId}/private/consultationOtp`);

    const outcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(bookingRef);
      if (!snap.exists) return { status: 404, error: "Booking not found" };
      const data = snap.data() || {};
      await assertAssignedWallPanelEmployee(caller, String(data.assignedEmployeeId || ""));
      if (String(data.status) === "CONSULTATION_IN_PROGRESS") return { ok: true };
      assertWallPanelTransition(String(data.status), "CONSULTATION_IN_PROGRESS");

      const now = Date.now();
      const lockedMs = Number(data.consultationOtpLockedUntil?.toDate?.()?.getTime?.() || 0);
      if (lockedMs > now) {
        return { status: 429, error: "Too many wrong OTP attempts. Try again later." };
      }
      const attempts = Number(data.consultationOtpAttempts || 0);
      if (attempts >= WALL_PANEL_MAX_OTP_ATTEMPTS) {
        tx.update(bookingRef, {
          consultationOtpLockedUntil: new Date(now + WALL_PANEL_OTP_LOCK_MS),
          updatedAt: FieldValue.serverTimestamp(),
        });
        return { status: 429, error: "Too many wrong OTP attempts. Locked for 10 minutes." };
      }
      const exp = data.consultationOtpExpiresAt?.toDate?.() as Date | undefined;
      if (exp && exp.getTime() < now) {
        return { status: 410, error: "OTP expired" };
      }
      if (!data.consultationOtpHash && !data.consultationOtp) {
        return { status: 409, error: "OTP not issued yet" };
      }
      const valid = verifyWallPanelOtpMatch({
        hash: data.consultationOtpHash,
        salt: data.consultationOtpSalt,
        legacyPlain: data.consultationOtp,
        entered: body.otp || "",
      });
      if (!valid) {
        const nextAttempts = attempts + 1;
        tx.update(bookingRef, {
          consultationOtpAttempts: nextAttempts,
          ...(nextAttempts >= WALL_PANEL_MAX_OTP_ATTEMPTS
            ? { consultationOtpLockedUntil: new Date(now + WALL_PANEL_OTP_LOCK_MS) }
            : {}),
          updatedAt: FieldValue.serverTimestamp(),
        });
        return {
          status: 403,
          error:
            nextAttempts >= WALL_PANEL_MAX_OTP_ATTEMPTS
              ? "Too many invalid OTP attempts. Locked for 10 minutes."
              : `Invalid OTP. ${WALL_PANEL_MAX_OTP_ATTEMPTS - nextAttempts} attempts remaining.`,
        };
      }
      tx.update(bookingRef, {
        status: "CONSULTATION_IN_PROGRESS",
        consultationOtpVerifiedAt: FieldValue.serverTimestamp(),
        consultationOtp: FieldValue.delete(),
        consultationOtpHash: FieldValue.delete(),
        consultationOtpSalt: FieldValue.delete(),
        consultationOtpAttempts: FieldValue.delete(),
        consultationOtpLockedUntil: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.delete(privateOtpRef);
      return { ok: true };
    });

    if (!outcome.ok) {
      return jsonWithCors(req, { error: outcome.error }, { status: outcome.status || 403 });
    }
    return jsonWithCors(req, { ok: true, bookingId });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(req, { error: publicErrorMessage(err, "OTP verification failed") }, { status });
  }
}
