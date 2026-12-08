import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { haversineDistanceKm } from "@/lib/geo";
import {
  assertBookingAccess,
  requireApiCaller,
  requirePartnerBookingAccess,
} from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";

export const runtime = "nodejs";

const STALE_LOCATION_MS = 3 * 60 * 1000;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

function isTrackableBookingStatus(statusRaw: unknown): boolean {
  const s = String(statusRaw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "");
  return (
    s === "assigned" ||
    s === "partnerontheway" ||
    s === "onway" ||
    s === "inprogress" ||
    s === "started"
  );
}

function extractCustomerCoords(booking: Record<string, unknown>): {
  lat: number | null;
  lng: number | null;
} {
  const addr = (booking.address || {}) as Record<string, unknown>;
  const lat = Number(addr.lat ?? booking.latitude);
  const lng = Number(addr.lng ?? booking.longitude);
  if (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
  ) {
    return { lat, lng };
  }
  return { lat: null, lng: null };
}

function toEpochMs(val: unknown): number | null {
  if (!val) return null;
  if (typeof val === "number" && Number.isFinite(val)) {
    return val < 1e12 ? val * 1000 : val;
  }
  if (val instanceof Date) return val.getTime();
  if (typeof val === "object" && typeof (val as { toMillis?: () => number }).toMillis === "function") {
    return (val as { toMillis: () => number }).toMillis();
  }
  return null;
}

async function computeRouteDistance(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
): Promise<{ distanceKm: number; durationMinutes: number; provider: string }> {
  const apiKey =
    process.env.GOOGLE_MAPS_SERVER_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_GEOCODING_API_KEY;

  if (apiKey) {
    try {
      const url = `https://maps.googleapis.com/maps/api/distancematrix/json?origins=${originLat},${originLng}&destinations=${destLat},${destLng}&mode=driving&key=${apiKey}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const data = await res.json();
        const el = data?.rows?.[0]?.elements?.[0];
        if (el?.status === "OK") {
          const distanceMeters = Number(el.distance?.value || 0);
          const durationSec = Number(el.duration?.value || 0);
          return {
            distanceKm: Math.round((distanceMeters / 1000) * 10) / 10,
            durationMinutes: Math.max(1, Math.round(durationSec / 60)),
            provider: "google",
          };
        }
      }
    } catch {
      /* fall through to urban Haversine estimate */
    }
  }

  const straightKm = haversineDistanceKm(originLat, originLng, destLat, destLng);
  const roadKm = Math.round(straightKm * 1.3 * 10) / 10;
  return {
    distanceKm: roadKm,
    durationMinutes: Math.max(2, Math.round((roadKm / 25) * 60)),
    provider: "haversine_estimate",
  };
}

/**
 * GET /api/bookings/tracking?bookingId=...
 * Authenticated customer or assigned partner fetches scoped live tracking + ETA.
 */
export async function GET(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const { searchParams } = new URL(req.url);
    const bookingId = String(searchParams.get("bookingId") || "").trim();
    if (!bookingId) {
      return jsonWithCors(req, { error: "bookingId is required." }, { status: 400 });
    }

    const db = getAdminDb();
    const bookingSnap = await db.doc(`bookings/${bookingId}`).get();
    if (!bookingSnap.exists) {
      return jsonWithCors(req, { error: "Booking not found." }, { status: 404 });
    }

    const booking = (bookingSnap.data() || {}) as Record<string, unknown>;
    assertBookingAccess(caller, booking);

    if (!isTrackableBookingStatus(booking.status)) {
      return jsonWithCors(req, {
        ok: true,
        active: false,
        available: false,
        reason: "BOOKING_NOT_TRACKABLE",
        tracking: null,
        distanceInfo: null,
      });
    }

    const trackSnap = await db.doc(`bookingTracking/${bookingId}`).get();
    const trackData = trackSnap.exists
      ? ((trackSnap.data() || {}) as Record<string, unknown>)
      : null;

    let lat = Number(trackData?.lat);
    let lng = Number(trackData?.lng);
    let updatedAtMs =
      toEpochMs(trackData?.updatedAt) ??
      toEpochMs(trackData?.clientUpdatedMs);
    let source = trackData ? "booking_tracking" : "none";

    // Fall back once to technician last-known coordinates only if bookingTracking has not received a ping yet
    if ((!Number.isFinite(lat) || !Number.isFinite(lng)) && booking.technicianId) {
      const techSnap = await db
        .doc(`technicians/${String(booking.technicianId)}`)
        .get();
      if (techSnap.exists) {
        const tech = (techSnap.data() || {}) as Record<string, unknown>;
        const loc = (tech.location || {}) as Record<string, unknown>;
        const tLat = Number(loc.lat ?? tech.latitude);
        const tLng = Number(loc.lng ?? tech.longitude);
        if (Number.isFinite(tLat) && Number.isFinite(tLng) && !(tLat === 0 && tLng === 0)) {
          lat = tLat;
          lng = tLng;
          updatedAtMs = toEpochMs(tech.lastLocationUpdatedAt);
          source = "partner_profile";
        }
      }
    }

    const hasPartnerCoords =
      Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);

    if (!hasPartnerCoords) {
      return jsonWithCors(req, {
        ok: true,
        active: true,
        available: false,
        reason: "WAITING_FOR_GPS",
        tracking: null,
        distanceInfo: null,
      });
    }

    const ageMs = updatedAtMs != null ? Math.max(0, Date.now() - updatedAtMs) : null;
    const isStale = ageMs == null || ageMs > STALE_LOCATION_MS;
    const cust = extractCustomerCoords(booking);
    const distanceInfo =
      cust.lat != null && cust.lng != null
        ? await computeRouteDistance(lat, lng, cust.lat, cust.lng)
        : null;

    return jsonWithCors(req, {
      ok: true,
      active: true,
      available: true,
      tracking: {
        lat,
        lng,
        updatedAtMs,
        ageSeconds: ageMs != null ? Math.round(ageMs / 1000) : null,
        isStale,
        source,
        lifecycleStatus: String(
          trackData?.lifecycleStatus || booking.lifecycleStatus || "",
        ),
      },
      distanceInfo,
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not fetch tracking status.") },
      { status },
    );
  }
}

/**
 * POST /api/bookings/tracking
 * Partner updates live travel GPS scoped to an active assigned booking.
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      lat?: number;
      lng?: number;
      accuracyMeters?: number;
      heading?: number;
      speed?: number;
      active?: boolean;
    };

    const bookingId = String(body.bookingId || "").trim();
    if (!bookingId) {
      return jsonWithCors(req, { error: "bookingId is required." }, { status: 400 });
    }

    const db = getAdminDb();
    await assertActivePartnerAccount(db, caller);

    const bookingRef = db.doc(`bookings/${bookingId}`);
    const snap = await bookingRef.get();
    if (!snap.exists) {
      return jsonWithCors(req, { error: "Booking not found." }, { status: 404 });
    }

    const booking = (snap.data() || {}) as Record<string, unknown>;
    requirePartnerBookingAccess(caller, booking);

    if (body.active === false || !isTrackableBookingStatus(booking.status)) {
      await db
        .doc(`bookingTracking/${bookingId}`)
        .set(
          {
            active: false,
            bookingId,
            customerId: String(booking.customerId || ""),
            technicianId: String(booking.technicianId || caller.uid),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        .catch(() => undefined);
      return jsonWithCors(req, { ok: true, active: false });
    }

    const lat = Number(body.lat);
    const lng = Number(body.lng);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180 ||
      (lat === 0 && lng === 0)
    ) {
      return jsonWithCors(
        req,
        { error: "Valid lat and lng coordinates are required." },
        { status: 400 },
      );
    }

    const trackingPayload: Record<string, unknown> = {
      active: true,
      bookingId,
      customerId: String(booking.customerId || ""),
      technicianId: String(booking.technicianId || caller.uid),
      lat,
      lng,
      status: String(booking.status || ""),
      lifecycleStatus: String(booking.lifecycleStatus || ""),
      clientUpdatedMs: Date.now(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (Number.isFinite(Number(body.accuracyMeters))) {
      trackingPayload.accuracyMeters = Math.round(Number(body.accuracyMeters));
    }
    if (Number.isFinite(Number(body.heading))) {
      trackingPayload.heading = Number(body.heading);
    }
    if (Number.isFinite(Number(body.speed))) {
      trackingPayload.speed = Number(body.speed);
    }

    await Promise.all([
      db.doc(`bookingTracking/${bookingId}`).set(trackingPayload, { merge: true }),
      db
        .doc(`technicians/${caller.uid}`)
        .update({
          latitude: lat,
          longitude: lng,
          location: { lat, lng },
          lastLocationUpdatedAt: FieldValue.serverTimestamp(),
        })
        .catch(() => undefined),
    ]);

    return jsonWithCors(req, { ok: true, active: true, updatedAtMs: Date.now() });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not update tracking location.") },
      { status },
    );
  }
}
