import type { Firestore } from "firebase-admin/firestore";
import {
  evaluateBookingOverdueHold,
  type OverdueHoldBookingInfo,
} from "@/lib/booking/holdPolicy";
import { notifyAdmins } from "@/lib/notifications/admin-notify";

export const OVERDUE_HOLD_WARNING_MESSAGE =
  "You have an unresolved booking that has been on hold for more than 48 hours. Please resolve or request cancellation of your previous booking before starting another job.";

/**
 * Checks whether a partner has ANY other active/paused booking unresolved for >48 hours
 * using server timestamps. Sends a deduplicated admin notification when found.
 */
export async function checkPartnerOverdueHoldBlock(
  db: Firestore,
  partnerId: string,
  targetBookingId: string,
): Promise<OverdueHoldBookingInfo | null> {
  if (!partnerId) return null;
  const serverNowMs = Date.now();
  const snap = await db
    .collection("bookings")
    .where("technicianId", "==", partnerId)
    .get();

  let worst: OverdueHoldBookingInfo | null = null;
  for (const docSnap of snap.docs) {
    if (docSnap.id === targetBookingId) continue;
    const data = (docSnap.data() || {}) as Record<string, unknown>;
    const info = evaluateBookingOverdueHold(docSnap.id, data, serverNowMs);
    if (!info) continue;
    if (!worst || info.holdHours > worst.holdHours) {
      worst = info;
    }
  }

  if (worst) {
    await notifyAdmins({
      eventType: "booking_overdue_hold_48h",
      category: "booking",
      title: `Overdue Booking (${worst.bookingCode}) — ${worst.holdHours}h Hold`,
      body: `Partner ${partnerId} has unresolved booking ${worst.bookingCode} (${worst.serviceName}) on hold for ${worst.holdHours} hours. New job start was blocked.`,
      bookingId: worst.id,
      technicianId: partnerId,
      link: "/bookings",
      dedupeKey: `overdue_hold_48h_${worst.id}`,
    }).catch(() => undefined);
  }

  return worst;
}
