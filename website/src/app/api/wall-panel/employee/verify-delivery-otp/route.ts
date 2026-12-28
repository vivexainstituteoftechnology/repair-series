import { FieldValue } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { assertAssignedWallPanelEmployee } from "@/lib/wall-panel/access";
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
    const privateOtpRef = db.doc(`wallPanelBookings/${bookingId}/private/deliveryOtp`);
    let customerId = "";
    let bookingCode = bookingId.slice(0, 8);

    const outcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(bookingRef);
      if (!snap.exists) return { status: 404, error: "Booking not found" };
      const data = snap.data() || {};
      customerId = String(data.customerId || "");
      bookingCode = String(data.bookingCode || bookingCode);
      await assertAssignedWallPanelEmployee(caller, String(data.assignedEmployeeId || ""));
      if (String(data.status) === "COMPLETED") return { ok: true, alreadyDone: true };
      if (String(data.status) !== "DELIVERY_OTP_PENDING") {
        return { status: 409, error: "Delivery OTP not pending" };
      }

      const now = Date.now();
      const lockedMs = Number(data.deliveryOtpLockedUntil?.toDate?.()?.getTime?.() || 0);
      if (lockedMs > now) {
        return { status: 429, error: "Too many wrong OTP attempts. Try again later." };
      }
      const attempts = Number(data.deliveryOtpAttempts || 0);
      if (attempts >= WALL_PANEL_MAX_OTP_ATTEMPTS) {
        tx.update(bookingRef, {
          deliveryOtpLockedUntil: new Date(now + WALL_PANEL_OTP_LOCK_MS),
          updatedAt: FieldValue.serverTimestamp(),
        });
        return { status: 429, error: "Too many wrong OTP attempts. Locked for 10 minutes." };
      }
      const exp = data.deliveryOtpExpiresAt?.toDate?.() as Date | undefined;
      if (exp && exp.getTime() < now) {
        return { status: 410, error: "OTP expired" };
      }
      if (!data.deliveryOtpHash && !data.deliveryOtp) {
        return { status: 409, error: "OTP not issued yet" };
      }
      const valid = verifyWallPanelOtpMatch({
        hash: data.deliveryOtpHash,
        salt: data.deliveryOtpSalt,
        legacyPlain: data.deliveryOtp,
        entered: body.otp || "",
      });
      if (!valid) {
        const nextAttempts = attempts + 1;
        tx.update(bookingRef, {
          deliveryOtpAttempts: nextAttempts,
          ...(nextAttempts >= WALL_PANEL_MAX_OTP_ATTEMPTS
            ? { deliveryOtpLockedUntil: new Date(now + WALL_PANEL_OTP_LOCK_MS) }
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
        status: "COMPLETED",
        deliveryOtpVerifiedAt: FieldValue.serverTimestamp(),
        deliveryOtp: FieldValue.delete(),
        deliveryOtpHash: FieldValue.delete(),
        deliveryOtpSalt: FieldValue.delete(),
        deliveryOtpAttempts: FieldValue.delete(),
        deliveryOtpLockedUntil: FieldValue.delete(),
        completedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.delete(privateOtpRef);
      return { ok: true, alreadyDone: false };
    });

    if (!outcome.ok) {
      return jsonWithCors(req, { error: outcome.error }, { status: outcome.status || 403 });
    }

    const { notifyAdmins, notifyUser } = await import("@/lib/notifications/admin-notify");
    await Promise.all([
      customerId
        ? notifyUser({
            collection: "customers",
            uid: customerId,
            eventType: "wall_panel_completed",
            type: "wall_panel",
            title: `Wall Panel Project Completed (${bookingCode})`,
            body: "Thank you! Your Wall Panel installation is now marked completed.",
            link: "/dashboard/bookings",
            data: { wallPanelBookingId: bookingId, bookingCode },
            dedupeKey: `wp_done_${bookingId}`,
          }).catch(() => undefined)
        : Promise.resolve(),
      notifyAdmins({
        eventType: "wall_panel_completed",
        category: "wall_panel",
        title: `Wall Panel Completed (${bookingCode})`,
        body: "Wall Panel delivery and installation OTP verified.",
        customerId: customerId || undefined,
        wallPanelBookingId: bookingId,
        link: "/wall-panels",
        dedupeKey: `admin_wp_done_${bookingId}`,
      }).catch(() => undefined),
    ]);

    return jsonWithCors(req, { ok: true, bookingId, status: "COMPLETED" });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(req, { error: publicErrorMessage(err, "Delivery verification failed") }, { status });
  }
}
