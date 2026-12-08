import { haversineDistanceKm, parseCoord, parseCoordLng } from "@/lib/geo";
import type { ApiCaller } from "@/lib/server/auth";

export const MAX_JOB_START_RADIUS_METERS = 500;

export function resolveBookingDestinationCoords(
  booking: Record<string, unknown>,
): { lat: number; lng: number } | null {
  const rootLat = parseCoord(booking.latitude);
  const rootLng = parseCoordLng(booking.longitude);
  if (rootLat != null && rootLng != null) {
    return { lat: rootLat, lng: rootLng };
  }

  const addr = booking.address;
  if (addr && typeof addr === "object" && !Array.isArray(addr)) {
    const rec = addr as Record<string, unknown>;
    const aLat = parseCoord(rec.lat ?? rec.latitude);
    const aLng = parseCoordLng(rec.lng ?? rec.longitude);
    if (aLat != null && aLng != null) {
      return { lat: aLat, lng: aLng };
    }
  }
  return null;
}

export function validatePartnerStartProximity(params: {
  caller: ApiCaller;
  booking: Record<string, unknown>;
  partnerLat?: unknown;
  partnerLng?: unknown;
}):
  | { ok: true; distanceMeters?: number }
  | { ok: false; status: number; code: string; error: string; distanceMeters?: number } {
  const { caller, booking } = params;
  if (caller.role === "admin" || caller.role === "internal") {
    return { ok: true };
  }

  const pLat = parseCoord(params.partnerLat);
  const pLng = parseCoordLng(params.partnerLng);
  if (pLat == null || pLng == null) {
    return {
      ok: false,
      status: 400,
      code: "GPS_LOCATION_REQUIRED",
      error:
        "Live GPS coordinates are required to verify you are within 500m of the customer's booking location.",
    };
  }

  const dest = resolveBookingDestinationCoords(booking);
  if (!dest) {
    return {
      ok: false,
      status: 400,
      code: "BOOKING_COORDS_MISSING",
      error:
        "Customer booking location coordinates are unavailable. Please contact Operations Support to start this job.",
    };
  }

  const distanceMeters = Math.round(
    haversineDistanceKm(pLat, pLng, dest.lat, dest.lng) * 1000,
  );
  if (distanceMeters > MAX_JOB_START_RADIUS_METERS) {
    const distanceLabel =
      distanceMeters >= 1000
        ? `${(distanceMeters / 1000).toFixed(2)} km`
        : `${distanceMeters} m`;
    return {
      ok: false,
      status: 403,
      code: "OUTSIDE_START_RADIUS",
      distanceMeters,
      error: `You are ${distanceLabel} away from the customer's location. Reach within 500 meters of the doorstep to start this booking.`,
    };
  }

  return { ok: true, distanceMeters };
}
