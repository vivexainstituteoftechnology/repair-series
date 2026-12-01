export const OFFLINE_BOOKING_ERROR =
  "You're currently offline. Please connect to the internet to confirm your booking.";

export function isBrowserOnline(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine !== false;
}

export async function requireOnlineForBooking(): Promise<void> {
  if (!isBrowserOnline()) {
    throw new Error(OFFLINE_BOOKING_ERROR);
  }
}
