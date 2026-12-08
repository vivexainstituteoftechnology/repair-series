import * as Location from "expo-location";
import { Linking, Platform } from "react-native";
import { doc, updateDoc, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";
import { PartnerApi } from "./apiClient";

export interface Coordinates {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
}

export const MAX_BOOKING_START_RADIUS_METERS = 500;

export type GpsVerificationResult =
  | { ok: true; coords: Coordinates; distanceMeters: number }
  | {
      ok: false;
      reason: "GPS_DISABLED" | "PERMISSION_DENIED" | "LOCATION_UNAVAILABLE" | "TARGET_COORDS_MISSING" | "OUT_OF_RANGE";
      distanceMeters?: number;
      coords?: Coordinates;
    };

export async function requestLocationPermissions(): Promise<boolean> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    return status === "granted";
  } catch (err) {
    console.warn("Location permission error:", err);
    return false;
  }
}

export async function getCurrentLocation(): Promise<Coordinates | null> {
  try {
    const hasPermission = await requestLocationPermissions();
    if (!hasPermission) return null;

    const location = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });

    return {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracyMeters:
        location.coords.accuracy != null ? Math.round(location.coords.accuracy) : undefined,
    };
  } catch (err) {
    console.warn("Failed to get current location:", err);
    return null;
  }
}

export async function getPreciseCurrentLocation(): Promise<
  | { ok: true; coords: Coordinates }
  | { ok: false; reason: "GPS_DISABLED" | "PERMISSION_DENIED" | "LOCATION_UNAVAILABLE" }
> {
  try {
    const servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => true);
    if (!servicesEnabled) {
      return { ok: false, reason: "GPS_DISABLED" };
    }

    const hasPermission = await requestLocationPermissions();
    if (!hasPermission) {
      return { ok: false, reason: "PERMISSION_DENIED" };
    }

    let pos: Location.LocationObject | null = null;
    try {
      pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Highest,
      });
    } catch {
      try {
        pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
      } catch {
        pos = null;
      }
    }

    if (
      !pos ||
      !Number.isFinite(pos.coords.latitude) ||
      !Number.isFinite(pos.coords.longitude)
    ) {
      return { ok: false, reason: "LOCATION_UNAVAILABLE" };
    }

    return {
      ok: true,
      coords: {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyMeters:
          pos.coords.accuracy != null ? Math.round(pos.coords.accuracy) : undefined,
      },
    };
  } catch (err) {
    console.warn("Failed to get precise GPS location:", err);
    return { ok: false, reason: "LOCATION_UNAVAILABLE" };
  }
}

/** Calculates straight-line Haversine distance in exact meters between two GPS coordinates. */
export function calculateDistanceMeters(
  lat1?: number | null,
  lon1?: number | null,
  lat2?: number | null,
  lon2?: number | null,
): number | null {
  if (
    lat1 == null ||
    lon1 == null ||
    lat2 == null ||
    lon2 == null ||
    !Number.isFinite(Number(lat1)) ||
    !Number.isFinite(Number(lon1)) ||
    !Number.isFinite(Number(lat2)) ||
    !Number.isFinite(Number(lon2))
  ) {
    return null;
  }
  const nLat1 = Number(lat1);
  const nLon1 = Number(lon1);
  const nLat2 = Number(lat2);
  const nLon2 = Number(lon2);
  const R = 6371000;
  const dLat = ((nLat2 - nLat1) * Math.PI) / 180;
  const dLon = ((nLon2 - nLon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((nLat1 * Math.PI) / 180) *
      Math.cos((nLat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/** Verifies whether partner's live GPS is within 500m of target customer booking coordinates. */
export async function verifyPartnerWithinBookingRadius(params: {
  targetLat?: number | null;
  targetLng?: number | null;
  partnerId?: string;
  maxMeters?: number;
}): Promise<GpsVerificationResult> {
  const maxMeters = params.maxMeters ?? MAX_BOOKING_START_RADIUS_METERS;
  const gps = await getPreciseCurrentLocation();
  if (!gps.ok) {
    return { ok: false, reason: gps.reason };
  }

  if (params.partnerId) {
    void updatePartnerLocationInDb(params.partnerId, gps.coords);
  }

  const dist = calculateDistanceMeters(
    gps.coords.latitude,
    gps.coords.longitude,
    params.targetLat,
    params.targetLng,
  );
  if (dist == null) {
    return { ok: false, reason: "TARGET_COORDS_MISSING", coords: gps.coords };
  }

  if (dist > maxMeters) {
    return {
      ok: false,
      reason: "OUT_OF_RANGE",
      distanceMeters: dist,
      coords: gps.coords,
    };
  }

  return { ok: true, coords: gps.coords, distanceMeters: dist };
}

export async function updatePartnerLocationInDb(
  partnerId: string,
  coords: Coordinates,
): Promise<void> {
  if (!partnerId || !coords) return;
  try {
    const ref = doc(db, "technicians", partnerId);
    await updateDoc(ref, {
      latitude: coords.latitude,
      longitude: coords.longitude,
      lastLocationUpdatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn("Could not sync partner location to Firestore:", err);
  }
}

let activeTravelSub: Location.LocationSubscription | null = null;
let activeTravelBookingId: string | null = null;
let lastTravelPushMs = 0;

/**
 * Starts live GPS travel updates scoped to an active booking while PARTNER_ON_THE_WAY.
 * Uses foreground location watch and automatically throttles network updates (~10s).
 */
export async function startActiveTravelTracking(bookingId: string): Promise<boolean> {
  const id = String(bookingId || "").trim();
  if (!id) return false;
  if (activeTravelBookingId === id && activeTravelSub) {
    return true;
  }

  await stopActiveTravelTracking();

  try {
    const hasPermission = await requestLocationPermissions();
    if (!hasPermission) return false;

    activeTravelBookingId = id;
    lastTravelPushMs = 0;

    // Push an immediate initial GPS reading if available
    const initial = await getPreciseCurrentLocation();
    if (initial.ok && activeTravelBookingId === id) {
      lastTravelPushMs = Date.now();
      void PartnerApi.updateBookingTracking({
        bookingId: id,
        lat: initial.coords.latitude,
        lng: initial.coords.longitude,
        accuracyMeters: initial.coords.accuracyMeters,
        active: true,
      }).catch(() => undefined);
    }

    activeTravelSub = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: 12000,
        distanceInterval: 20,
      },
      (loc) => {
        if (activeTravelBookingId !== id) return;
        const now = Date.now();
        if (now - lastTravelPushMs < 9500) return;
        lastTravelPushMs = now;
        void PartnerApi.updateBookingTracking({
          bookingId: id,
          lat: loc.coords.latitude,
          lng: loc.coords.longitude,
          accuracyMeters:
            loc.coords.accuracy != null ? Math.round(loc.coords.accuracy) : undefined,
          heading:
            loc.coords.heading != null && loc.coords.heading >= 0
              ? loc.coords.heading
              : undefined,
          speed:
            loc.coords.speed != null && loc.coords.speed >= 0
              ? loc.coords.speed
              : undefined,
          active: true,
        }).catch(() => undefined);
      },
    );
    return true;
  } catch (err) {
    console.warn("Could not start active travel tracking:", err);
    activeTravelBookingId = null;
    activeTravelSub = null;
    return false;
  }
}

/** Stops live travel GPS watch cleanly (called on arrival, job start, complete, or cancel). */
export async function stopActiveTravelTracking(bookingId?: string): Promise<void> {
  const targetId = String(bookingId || activeTravelBookingId || "").trim();
  if (activeTravelSub) {
    try {
      activeTravelSub.remove();
    } catch {
      /* ignore */
    }
    activeTravelSub = null;
  }
  activeTravelBookingId = null;
  if (targetId) {
    void PartnerApi.updateBookingTracking({
      bookingId: targetId,
      active: false,
    }).catch(() => undefined);
  }
}

/**
 * Calculates straight line distance in kilometers between two coordinates.
 */
export function calculateDistanceKm(
  lat1?: number,
  lon1?: number,
  lat2?: number,
  lon2?: number,
): number | null {
  if (
    lat1 == null ||
    lon1 == null ||
    lat2 == null ||
    lon2 == null ||
    !Number.isFinite(lat1) ||
    !Number.isFinite(lon1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lon2)
  ) {
    return null;
  }

  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

/**
 * Opens Google Maps (Android/iOS) or Apple Maps (iOS) with navigation route.
 */
export async function openMapsNavigation(
  addressString?: string,
  lat?: number,
  lng?: number,
): Promise<void> {
  let url = "";

  if (lat && lng && Number.isFinite(lat) && Number.isFinite(lng)) {
    if (Platform.OS === "ios") {
      url = `maps://?daddr=${lat},${lng}&dirflg=d`;
    } else {
      url = `google.navigation:q=${lat},${lng}`;
    }
  } else if (addressString && addressString.trim()) {
    const encoded = encodeURIComponent(addressString.trim());
    if (Platform.OS === "ios") {
      url = `maps://?daddr=${encoded}&dirflg=d`;
    } else {
      url = `https://www.google.com/maps/dir/?api=1&destination=${encoded}`;
    }
  } else {
    throw new Error("No address or coordinates available for navigation.");
  }

  const supported = await Linking.canOpenURL(url).catch(() => false);
  if (supported) {
    await Linking.openURL(url);
  } else {
    // Fallback to web Google Maps
    const query =
      lat && lng ? `${lat},${lng}` : encodeURIComponent(addressString || "");
    await Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${query}`);
  }
}
