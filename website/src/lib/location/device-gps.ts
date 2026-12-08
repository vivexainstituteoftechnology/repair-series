"use client";

export type GpsCoords = {
  lat: number;
  lng: number;
};

/** Web browser GPS helper with clear permission / availability error messages. */
export async function requestDeviceGpsCoordinates(): Promise<GpsCoords> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    throw new Error("Location detection is not supported on this device. Please select an address or search manually.");
  }

  return new Promise<GpsCoords>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error("Location permission was denied. Please enable location access in browser settings or choose a saved address."));
          return;
        }
        if (err.code === err.POSITION_UNAVAILABLE) {
          reject(new Error("GPS location is currently unavailable. Please turn on device location or search your address manually."));
          return;
        }
        reject(new Error("Location request timed out. Please try again or pick a saved address."));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60_000 },
    );
  });
}
