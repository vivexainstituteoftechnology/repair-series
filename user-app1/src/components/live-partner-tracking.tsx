"use client";

import { doc, onSnapshot } from "firebase/firestore";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  ShieldCheck,
  User,
} from "lucide-react";
import { RemoteImage as Image } from "@/components/remote-image";
import { useAuth } from "@/hooks/use-auth";
import { getDb } from "@/lib/firebase/firestore";
import {
  normalizeLifecycleStatus,
  normalizeStatus,
} from "@/lib/booking/status";
import type { BookingDoc, TechnicianDoc } from "@/lib/booking/types";

type Props = {
  booking: BookingDoc;
  technician: TechnicianDoc | null;
};

type TrackingState = {
  lat: number;
  lng: number;
  updatedAtMs: number | null;
  ageSeconds: number | null;
  isStale: boolean;
  source: string;
};

type DistanceInfo = {
  distanceKm: number;
  durationMinutes: number;
  provider?: string;
};

const STALE_MS = 3 * 60 * 1000;
const GOOGLE_MAPS_JS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";

declare global {
  interface Window {
    google?: {
      maps?: {
        Map: new (el: HTMLElement, opts: Record<string, unknown>) => {
          setCenter: (pos: { lat: number; lng: number }) => void;
          fitBounds: (bounds: unknown, padding?: number) => void;
        };
        Marker: new (opts: Record<string, unknown>) => {
          setPosition: (pos: { lat: number; lng: number }) => void;
          setMap: (map: unknown) => void;
        };
        LatLngBounds: new () => {
          extend: (pos: { lat: number; lng: number }) => void;
        };
        SymbolPath?: { CIRCLE: unknown };
      };
    };
  }
}

let googleMapsLoaderPromise: Promise<boolean> | null = null;
function loadGoogleMapsSdk(): Promise<boolean> {
  if (typeof window === "undefined" || !GOOGLE_MAPS_JS_KEY) {
    return Promise.resolve(false);
  }
  if (window.google?.maps?.Map) {
    return Promise.resolve(true);
  }
  if (googleMapsLoaderPromise) return googleMapsLoaderPromise;

  googleMapsLoaderPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      "script[data-rs-gmaps='1']",
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.google?.maps?.Map)));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      GOOGLE_MAPS_JS_KEY,
    )}`;
    script.async = true;
    script.defer = true;
    script.dataset.rsGmaps = "1";
    script.onload = () => resolve(Boolean(window.google?.maps?.Map));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
  return googleMapsLoaderPromise;
}

function toEpochMs(v: unknown): number | null {
  if (!v) return null;
  if (typeof v === "number" && Number.isFinite(v)) {
    return v < 1e12 ? v * 1000 : v;
  }
  if (v instanceof Date) return v.getTime();
  if (typeof v === "object" && typeof (v as { toMillis?: () => number }).toMillis === "function") {
    return (v as { toMillis: () => number }).toMillis();
  }
  return null;
}

export function LivePartnerTracking({ booking, technician }: Props) {
  const { user } = useAuth();
  const db = useMemo(() => getDb(), []);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<{
    map: InstanceType<NonNullable<NonNullable<Window["google"]>["maps"]>["Map"]>;
    partnerMarker: InstanceType<NonNullable<NonNullable<Window["google"]>["maps"]>["Marker"]>;
    customerMarker: InstanceType<NonNullable<NonNullable<Window["google"]>["maps"]>["Marker"]>;
  } | null>(null);

  const [sdkReady, setSdkReady] = useState(false);
  const [liveTrackRecord, setLiveTrackRecord] = useState<{
    bookingId: string;
    data: TrackingState;
  } | null>(null);
  const [distanceInfo, setDistanceInfo] = useState<DistanceInfo | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);

  useEffect(() => {
    const syncNow = () => setNowMs(Date.now());
    const initTimer = setTimeout(syncNow, 0);
    const interval = setInterval(syncNow, 30000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
    };
  }, []);

  const statusNorm = normalizeStatus(booking.status);
  const lc = normalizeLifecycleStatus(booking);
  const isTrackable =
    Boolean(technician) &&
    statusNorm !== "completed" &&
    statusNorm !== "cancelled" &&
    statusNorm !== "canceled" &&
    (statusNorm === "assigned" ||
      statusNorm === "accepted" ||
      statusNorm === "inprogress" ||
      statusNorm === "started" ||
      statusNorm === "partnerontheway" ||
      statusNorm === "onway" ||
      statusNorm === "arrived");

  // Customer coordinates
  const addressObj = (booking.address || {}) as Record<string, unknown>;
  const custLatRaw = Number(addressObj.lat ?? booking.latitude);
  const custLngRaw = Number(addressObj.lng ?? booking.longitude);
  const hasCustomerCoords =
    Number.isFinite(custLatRaw) &&
    Number.isFinite(custLngRaw) &&
    !(custLatRaw === 0 && custLngRaw === 0);
  const custLat = hasCustomerCoords ? custLatRaw : null;
  const custLng = hasCustomerCoords ? custLngRaw : null;

  // Fallback technician doc coordinates (with timestamp staleness check)
  const techRec = (technician || {}) as Record<string, unknown>;
  const techLoc = (technician?.location || {}) as Record<string, unknown>;
  const docLatRaw = Number(techLoc.lat ?? technician?.latitude);
  const docLngRaw = Number(techLoc.lng ?? technician?.longitude);
  const docUpdatedMs = toEpochMs(techRec.lastLocationUpdatedAt);
  const hasDocCoords =
    Number.isFinite(docLatRaw) &&
    Number.isFinite(docLngRaw) &&
    !(docLatRaw === 0 && docLngRaw === 0);

  // Realtime listener on scoped bookingTracking/{bookingId}
  useEffect(() => {
    if (!db || !booking.id || !isTrackable) {
      return;
    }
    const unsub = onSnapshot(
      doc(db, "bookingTracking", booking.id),
      (snap) => {
        if (!snap.exists()) return;
        const d = (snap.data() || {}) as Record<string, unknown>;
        if (d.active === false) return;
        const lat = Number(d.lat);
        const lng = Number(d.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
          return;
        }
        const updatedAtMs = toEpochMs(d.updatedAt) ?? toEpochMs(d.clientUpdatedMs);
        const curMs = Date.now();
        const ageSeconds =
          updatedAtMs != null ? Math.max(0, Math.round((curMs - updatedAtMs) / 1000)) : null;
        setLiveTrackRecord({
          bookingId: booking.id,
          data: {
            lat,
            lng,
            updatedAtMs,
            ageSeconds,
            isStale: updatedAtMs == null || curMs - updatedAtMs > STALE_MS,
            source: "booking_tracking",
          },
        });
      },
      () => {
        /* fallback API poller still runs smoothly */
      },
    );
    return () => unsub();
  }, [db, booking.id, isTrackable]);

  // Authenticated tracking + ETA polling (15s)
  useEffect(() => {
    if (!isTrackable || !booking.id || !user) return;
    let cancelled = false;

    const poll = async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch(
          `/api/bookings/tracking?bookingId=${encodeURIComponent(booking.id)}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          available?: boolean;
          tracking?: TrackingState | null;
          distanceInfo?: DistanceInfo | null;
        };
        if (cancelled) return;
        if (data.available && data.tracking) {
          setLiveTrackRecord({ bookingId: booking.id, data: data.tracking });
        }
        if (data.distanceInfo) {
          setDistanceInfo(data.distanceInfo);
        }
      } catch {
        /* non-blocking */
      }
    };

    void poll();
    const timer = setInterval(() => {
      void poll();
    }, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isTrackable, booking.id, user]);

  // Load interactive Google Maps SDK if key is configured
  useEffect(() => {
    if (!GOOGLE_MAPS_JS_KEY || !isTrackable) return;
    let cancelled = false;
    void loadGoogleMapsSdk().then((ok) => {
      if (!cancelled) setSdkReady(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [isTrackable]);

  const liveTrack =
    isTrackable && liveTrackRecord?.bookingId === booking.id ? liveTrackRecord.data : null;

  const effectivePartnerLat =
    liveTrack?.lat ?? (hasDocCoords ? docLatRaw : null);
  const effectivePartnerLng =
    liveTrack?.lng ?? (hasDocCoords ? docLngRaw : null);
  const effectiveUpdatedMs =
    liveTrack?.updatedAtMs ?? (hasDocCoords ? docUpdatedMs : null);
  const ageMinutes =
    effectiveUpdatedMs != null && nowMs > 0
      ? Math.max(0, Math.round((nowMs - effectiveUpdatedMs) / 60000))
      : null;
  const isStaleSignal =
    effectiveUpdatedMs == null || (nowMs > 0 && nowMs - effectiveUpdatedMs > STALE_MS);
  const hasPartnerCoords =
    effectivePartnerLat != null && effectivePartnerLng != null;

  // Compute direct distance fallback if server endpoint has not yet populated distanceInfo
  useEffect(() => {
    if (!isTrackable || !hasCustomerCoords || !hasPartnerCoords || distanceInfo) return;
    let cancelled = false;
    void fetch(
      `/api/maps/distance?originLat=${effectivePartnerLat}&originLng=${effectivePartnerLng}&destLat=${custLat}&destLng=${custLng}`,
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d && Number.isFinite(Number(d.distanceKm))) {
          setDistanceInfo({
            distanceKm: Number(d.distanceKm),
            durationMinutes: Number(d.durationMinutes) || 2,
            provider: String(d.provider || "estimate"),
          });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    isTrackable,
    hasCustomerCoords,
    hasPartnerCoords,
    effectivePartnerLat,
    effectivePartnerLng,
    custLat,
    custLng,
    distanceInfo,
  ]);

  // Initialize or smoothly update Google Maps JS markers without full reloads
  useEffect(() => {
    const gm = window.google?.maps;
    if (!sdkReady || !gm || !mapContainerRef.current) return;
    const center =
      hasPartnerCoords
        ? { lat: effectivePartnerLat!, lng: effectivePartnerLng! }
        : hasCustomerCoords
          ? { lat: custLat!, lng: custLng! }
          : null;
    if (!center) return;

    if (!mapInstanceRef.current) {
      const map = new gm.Map(mapContainerRef.current, {
        center,
        zoom: 14,
        disableDefaultUI: true,
        zoomControl: true,
      });
      const partnerMarker = new gm.Marker({
        position: hasPartnerCoords
          ? { lat: effectivePartnerLat!, lng: effectivePartnerLng! }
          : center,
        map: hasPartnerCoords ? map : null,
        title: technician?.name || "Service Partner",
        label: "P",
      });
      const customerMarker = new gm.Marker({
        position: hasCustomerCoords ? { lat: custLat!, lng: custLng! } : center,
        map: hasCustomerCoords ? map : null,
        title: "Service Address",
        label: "H",
      });
      if (hasPartnerCoords && hasCustomerCoords) {
        const bounds = new gm.LatLngBounds();
        bounds.extend({ lat: effectivePartnerLat!, lng: effectivePartnerLng! });
        bounds.extend({ lat: custLat!, lng: custLng! });
        map.fitBounds(bounds, 48);
      }
      mapInstanceRef.current = { map, partnerMarker, customerMarker };
      return;
    }

    const inst = mapInstanceRef.current;
    if (hasPartnerCoords) {
      inst.partnerMarker.setPosition({
        lat: effectivePartnerLat!,
        lng: effectivePartnerLng!,
      });
      inst.partnerMarker.setMap(inst.map);
    }
    if (hasCustomerCoords) {
      inst.customerMarker.setPosition({ lat: custLat!, lng: custLng! });
      inst.customerMarker.setMap(inst.map);
    }
    if (hasPartnerCoords && hasCustomerCoords) {
      const bounds = new gm.LatLngBounds();
      bounds.extend({ lat: effectivePartnerLat!, lng: effectivePartnerLng! });
      bounds.extend({ lat: custLat!, lng: custLng! });
      inst.map.fitBounds(bounds, 48);
    } else {
      inst.map.setCenter(center);
    }
  }, [
    sdkReady,
    hasPartnerCoords,
    effectivePartnerLat,
    effectivePartnerLng,
    hasCustomerCoords,
    custLat,
    custLng,
    technician?.name,
  ]);

  if (!isTrackable || !technician) {
    return null;
  }

  // Round to 4 decimals (~11m) so iframe doesn't thrash on micro GPS jitter
  const routeEmbedUrl =
    hasPartnerCoords && hasCustomerCoords
      ? `https://www.google.com/maps?saddr=${effectivePartnerLat!.toFixed(4)},${effectivePartnerLng!.toFixed(4)}&daddr=${custLat!.toFixed(4)},${custLng!.toFixed(4)}&output=embed`
      : hasCustomerCoords
        ? `https://www.google.com/maps?q=${custLat!.toFixed(4)},${custLng!.toFixed(4)}&z=15&output=embed`
        : null;

  const googleMapsDirectionsUrl =
    hasPartnerCoords && hasCustomerCoords
      ? `https://www.google.com/maps/dir/?api=1&origin=${effectivePartnerLat},${effectivePartnerLng}&destination=${custLat},${custLng}`
      : hasCustomerCoords
        ? `https://www.google.com/maps?q=${custLat},${custLng}`
        : null;

  const isStarted = statusNorm === "started" || statusNorm === "inprogress";
  const isArrived = lc === "PARTNER_ARRIVED" || Boolean(booking.arrivalVerified);
  const isEnRoute = lc === "PARTNER_ON_THE_WAY" || statusNorm === "partnerontheway" || statusNorm === "onway";

  const headlineSubtext = isStarted
    ? "Service is currently in progress at your address"
    : isArrived
      ? "Partner has arrived near your doorstep"
      : isEnRoute
        ? "Your Repair Series partner is travelling to your address"
        : "Partner assigned — live route starts once travel begins";

  return (
    <div className="overflow-hidden rounded-[24px] border border-orange-200 bg-white shadow-sm">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-100 bg-orange-50/70 px-5 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-2xl bg-[#C86A37] text-white shadow-xs">
            <Navigation className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-extrabold text-[#0a0f1c]">
                Live Partner Tracking
              </h2>
              {hasPartnerCoords ? (
                <span
                  className={[
                    "rounded-full px-2 py-0.5 text-[10px] font-bold",
                    isStaleSignal
                      ? "bg-amber-100 text-amber-800"
                      : "bg-emerald-100 text-emerald-700",
                  ].join(" ")}
                >
                  {isStaleSignal
                    ? ageMinutes != null
                      ? `Last seen ${ageMinutes}m ago`
                      : "Signal updating"
                    : "Live GPS"}
                </span>
              ) : null}
            </div>
            <p className="text-xs font-medium text-[#64748b]">{headlineSubtext}</p>
          </div>
        </div>

        {distanceInfo ? (
          <div className="flex items-center gap-3">
            <div className="text-right">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                ETA
              </span>
              <span className="text-base font-black text-[#C86A37] sm:text-lg">
                ~{distanceInfo.durationMinutes} min
              </span>
            </div>
            <div className="h-7 w-px bg-orange-200" />
            <div className="text-right">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Distance
              </span>
              <span className="text-sm font-extrabold text-slate-900 sm:text-base">
                {distanceInfo.distanceKm} km
              </span>
            </div>
          </div>
        ) : null}
      </div>

      {/* Interactive Google Map (JS SDK when configured, Google Maps Embed fallback) */}
      <div className="relative h-56 w-full bg-slate-100 sm:h-64">
        {sdkReady ? (
          <div ref={mapContainerRef} className="size-full" />
        ) : routeEmbedUrl ? (
          <iframe
            title="Live Route to Doorstep"
            src={routeEmbedUrl}
            className="size-full border-0"
            loading="lazy"
          />
        ) : (
          <div className="flex size-full flex-col items-center justify-center p-6 text-center text-slate-500">
            <MapPin className="size-8 text-[#C86A37]" />
            <p className="mt-2 text-sm font-bold text-slate-700">
              {isEnRoute
                ? "Waiting for live GPS signal"
                : "Partner location appears when travel begins"}
            </p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              We automatically share live distance and arrival ETA as soon as your technician departs.
            </p>
          </div>
        )}

        {googleMapsDirectionsUrl ? (
          <a
            href={googleMapsDirectionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-[#C86A37] shadow-md backdrop-blur-xs transition hover:bg-[#FFF7ED]"
          >
            <ExternalLink className="size-3.5" />
            Open in Google Maps
          </a>
        ) : null}
      </div>

      {!hasPartnerCoords && (
        <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50 px-5 py-2.5 text-xs text-slate-600">
          <Clock className="size-3.5 shrink-0 text-[#C86A37]" />
          <span>
            Live GPS coordinates are currently unavailable. Use Call or Chat below if needed.
          </span>
        </div>
      )}

      {/* Compact Verified Partner Summary Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-4 sm:px-6 sm:py-4">
        <div className="flex items-center gap-3">
          <div className="relative size-11 shrink-0 overflow-hidden rounded-full border border-[#C86A37]/25 bg-gray-100">
            {technician.profilePhotoUrl ? (
              <Image
                src={technician.profilePhotoUrl}
                alt={technician.name ?? "Partner"}
                fill
                className="object-cover"
              />
            ) : (
              <div className="flex size-full items-center justify-center text-slate-400">
                <User className="size-5" />
              </div>
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-slate-900">
                {technician.name ?? "Service Partner"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                <ShieldCheck className="size-3 text-emerald-600" />
                Verified
              </span>
            </div>
            {technician.phone ? (
              <p className="text-xs text-slate-500">{technician.phone}</p>
            ) : null}
          </div>
        </div>

        {technician.phone ? (
          <a
            href={`tel:${technician.phone}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-800 shadow-2xs transition hover:bg-slate-50"
          >
            <Phone className="size-3.5 text-[#C86A37]" />
            Call Partner
          </a>
        ) : null}
      </div>
    </div>
  );
}
