import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { assertAssignedWallPanelEmployee } from "@/lib/wall-panel/access";
import { assertWallPanelTransition } from "@/lib/wall-panel/status";
import { generateWallPanelOtp, otpExpiryDate } from "@/lib/wall-panel/otp";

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
    const otp = generateWallPanelOtp();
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
      if (status === "ARRIVAL_OTP_PENDING" && data.consultationOtp) return;
      assertWallPanelTransition(status, "ARRIVAL_OTP_PENDING");
      tx.update(bookingRef, {
        status: "ARRIVAL_OTP_PENDING",
        consultationOtp: otp,
        consultationOtpExpiresAt: Timestamp.fromDate(expires),
        arrivalMarkedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    if (customerId) {
      const { notifyUser } = await import("@/lib/notifications/admin-notify");
      await notifyUser({
        collection: "customers",
        uid: customerId,
        eventType: "wall_panel_arrived",
        type: "wall_panel",
        title: `Specialist Arrived (${bookingCode})`,
        body: "Our Wall Panel specialist has arrived. Open Repair Series to share your arrival OTP.",
        link: "/dashboard/bookings",
        data: { wallPanelBookingId: bookingId, bookingCode },
        dedupeKey: `wp_arrived_${bookingId}`,
      }).catch(() => undefined);
    }

    return jsonWithCors(req, { ok: true, bookingId, message: "OTP sent to customer" });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(req, { error: publicErrorMessage(err, "Could not mark arrival") }, { status });
  }
}
