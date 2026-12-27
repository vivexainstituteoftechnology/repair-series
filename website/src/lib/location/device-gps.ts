"use client";

import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";

export type GpsCoords = {
  lat: number;
  lng: number;
};

/**
 * Native Capacitor GPS + Web fallback helper.
 * Explicitly requests runtime Android/iOS location permissions before reading GPS.
 */
export async function requestDeviceGpsCoordinates(): Promise<GpsCoords> {
  if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
    try {
      const perms = await Geolocation.checkPermissions();
      if (perms.location !== "granted" && perms.coarseLocation !== "granted") {
        const requested = await Geolocation.requestPermissions({
          permissions: ["location"],
        });
        if (requested.location !== "granted" && requested.coarseLocation !== "granted") {
          throw new Error(
            "Location permission denied. Enable Location for Repair Series in Settings or select a saved address.",
          );
        }
      }
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 60_000,
      });
      return { lat: pos.coords.latitude, lng: pos.coords.longitude };
    } catch (err) {
      if (err instanceof Error && /permission|denied|settings/i.test(err.message)) {
        throw err;
      }
      throw new Error(
        "Unable to fetch GPS location. Make sure device GPS/Location is turned ON, or select a saved address.",
      );
    }
  }

  if (typeof navigator === "undefined" || !navigator.geolocation) {
    throw new Error(
      "Location detection is not supported on this device. Please select or add an address manually.",
    );
  }

  return new Promise<GpsCoords>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error("Location permission was denied. Enable location access or choose a saved address."),
          );
          return;
        }
        reject(
          new Error("Could not detect GPS location. Check your device location settings or enter address manually."),
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60_000 },
    );
  });
}
