import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertBookingAccess, requireApiCaller } from "@/lib/server/auth";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { notifyAdmins } from "@/lib/notifications/admin-notify";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Allows authenticated booking participants (customer/partner/admin) to
 * emit a deduplicated real-time Admin notification + Web Push on key booking events.
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      eventType?: string;
      bookingId?: string;
      serviceName?: string;
      bookingCode?: string;
      title?: string;
      body?: string;
    };

    const bookingId = String(body.bookingId || "").trim();
    const eventType = String(body.eventType || "created").trim();
    if (!bookingId) {
      return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });
    }

    const bookingSnap = await getAdminDb().doc(`bookings/${bookingId}`).get();
    if (!bookingSnap.exists) {
      return jsonWithCors(req, { error: "Booking not found" }, { status: 404 });
    }
    const booking = (bookingSnap.data() || {}) as Record<string, unknown>;
    await assertBookingAccess(caller, booking);

    const serviceLabel = String(booking.serviceName || "Service booking").trim();
    const code = String(booking.bookingCode || bookingId.slice(0, 8)).trim();
    const customerName = String(booking.customerName || "Customer").trim();

    const defaultCopy: Record<string, { title: string; body: string; link: string }> = {
      created: {
        title: `New Booking: ${serviceLabel}`,
        body: `${customerName} booked ${serviceLabel} (${code}).`,
        link: "/bookings",
      },
      cancelled: {
        title: `Booking Cancelled (${code})`,
        body: `${serviceLabel} was cancelled.`,
        link: "/bookings",
      },
      rescheduled: {
        title: `Booking Rescheduled (${code})`,
        body: `${serviceLabel} slot was rescheduled.`,
        link: "/bookings",
      },
      assigned: {
        title: `Partner Assigned (${code})`,
        body: `Partner assigned for ${serviceLabel}.`,
        link: "/bookings",
      },
    };

    // Always derive notification copy server-side from booking data (never trust caller title/body)
    const copy = defaultCopy[eventType] || {
      title: `Booking Update (${code})`,
      body: `${serviceLabel} updated (${eventType.slice(0, 40)}).`,
      link: "/bookings",
    };

    const result = await notifyAdmins({
      eventType,
      category: "booking",
      title: copy.title,
      body: copy.body,
      bookingId,
      customerId: booking.customerId ? String(booking.customerId) : undefined,
      technicianId: booking.technicianId ? String(booking.technicianId) : undefined,
      link: copy.link,
      dedupeKey: `admin_${bookingId}_${eventType}`,
    });

    return jsonWithCors(req, result);
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Failed to notify admins") },
      { status },
    );
  }
}
