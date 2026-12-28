import { type Firestore } from "firebase/firestore";
import { getAuthClient } from "@/lib/firebase/auth";

/**
 * Reschedule a New/Assigned booking via the verified server API route.
 */
export async function rescheduleBooking(
  _db: Firestore,
  params: {
    bookingId: string;
    customerId: string;
    dateKey: string;
    slotId?: string;
    slotIndex?: number;
    startMin?: number;
    endMin?: number;
    durationMinutes?: number;
    reservedSlotIndices?: number[];
  },
): Promise<void> {
  const liveUser = getAuthClient()?.currentUser;
  if (!liveUser) {
    throw Object.assign(new Error("Sign in required"), { status: 401 });
  }
  const token = await liveUser.getIdToken();
  const res = await fetch("/api/bookings/reschedule", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      bookingId: params.bookingId,
      dateKey: params.dateKey,
      slotId: params.slotId,
      slotIndex: params.slotIndex,
      startMin: params.startMin,
      endMin: params.endMin,
      durationMinutes: params.durationMinutes,
      reservedSlotIndices: params.reservedSlotIndices,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) {
    throw Object.assign(new Error(json.error || "Could not reschedule booking."), {
      status: res.status,
      code: json.code,
    });
  }
}
