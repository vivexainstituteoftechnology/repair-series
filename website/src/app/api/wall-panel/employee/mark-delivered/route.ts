import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { assertAssignedWallPanelEmployee } from "@/lib/wall-panel/access";
import { generateWallPanelOtp, hashWallPanelOtp, otpExpiryDate } from "@/lib/wall-panel/otp";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as { bookingId?: string };
    const bookingId = String(body.bookingId || "").trim();
    if (!bookingId) return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });

    const db = getAdminDb();
    const bookingRef = db.doc(`wallPanelBookings/${bookingId}`);
    const privateOtpRef = db.doc(`wallPanelBookings/${bookingId}/private/deliveryOtp`);
    const otp = generateWallPanelOtp();
    const { salt, hash } = hashWallPanelOtp(otp);
    const expires = otpExpiryDate(30);
    let customerId = "";
    let bookingCode = bookingId.slice(0, 8);

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(bookingRef);
      if (!snap.exists) throw Object.assign(new Error("Booking not found"), { status: 404 });
      const data = snap.data() || {};
      customerId = String(data.customerId || "");
      bookingCode = String(data.bookingCode || bookingCode);
      await assertAssignedWallPanelEmployee(caller, String(data.assignedEmployeeId || ""));
      const status = String(data.status || "");
      if (status !== "QUOTATION_ACCEPTED" && status !== "DELIVERY_IN_PROGRESS" && status !== "DELIVERY_OTP_PENDING") {
        throw Object.assign(new Error("Booking is not ready for delivery confirmation"), { status: 409 });
      }
      if (status === "DELIVERY_OTP_PENDING") {
        const lastSentMs = Number(data.deliveryOtpLastSentAt?.toDate?.()?.getTime?.() || 0);
        if (lastSentMs && Date.now() - lastSentMs < 30_000) return;
      }
      tx.set(privateOtpRef, {
        otp,
        expiresAt: Timestamp.fromDate(expires),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(bookingRef, {
        status: "DELIVERY_OTP_PENDING",
        deliveryOtp: FieldValue.delete(),
        deliveryOtpHash: hash,
        deliveryOtpSalt: salt,
        deliveryOtpExpiresAt: Timestamp.fromDate(expires),
        deliveryOtpLastSentAt: FieldValue.serverTimestamp(),
        deliveryOtpAttempts: 0,
        deliveryOtpLockedUntil: FieldValue.delete(),
        deliveryMarkedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    if (customerId) {
      const { notifyUser } = await import("@/lib/notifications/admin-notify");
      await notifyUser({
        collection: "customers",
        uid: customerId,
        eventType: "wall_panel_delivery_otp",
        type: "wall_panel",
        title: `Wall Panel Delivery Verification (${bookingCode})`,
        body: "Your Wall Panel order is ready for completion. Open Repair Series to share your delivery OTP.",
        link: "/dashboard/bookings",
        data: { wallPanelBookingId: bookingId, bookingCode },
        dedupeKey: `wp_delivery_otp_${bookingId}`,
      }).catch(() => undefined);
    }

    return jsonWithCors(req, { ok: true, bookingId, message: "Delivery OTP sent to customer" });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(req, { error: publicErrorMessage(err, "Could not mark delivered") }, { status });
  }
}
