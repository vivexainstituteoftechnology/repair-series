"use client";

import { Capacitor } from "@capacitor/core";
import { Network } from "@capacitor/network";

export const OFFLINE_BOOKING_ERROR =
  "You're currently offline. Please connect to the internet to confirm your booking.";

export async function isDeviceOnline(): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return false;
  }
  if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
    try {
      const status = await Network.getStatus();
      return status.connected;
    } catch {
      return typeof navigator === "undefined" ? true : navigator.onLine !== false;
    }
  }
  return true;
}

export async function requireOnlineForBooking(): Promise<void> {
  const online = await isDeviceOnline();
  if (!online) {
    throw new Error(OFFLINE_BOOKING_ERROR);
  }
}
