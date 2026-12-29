"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { reverseGeocode } from "@/lib/geocode";
import { dispatchLocationChanged } from "@/lib/location/events";
import {
  formatShortLocationLabel,
  isReadableLocationLabel,
  loadStoredUserLocation,
  saveStoredUserLocation,
  type StoredUserLocation,
} from "@/lib/location/user-location";

const BACKGROUND_GPS_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes (local-only, zero DB writes)

async function isGeolocationPermissionGranted(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    if (Capacitor.isNativePlatform()) {
      const perm = await Geolocation.checkPermissions();
      return perm.location === "granted" || perm.coarseLocation === "granted";
    }
    if (navigator.permissions && typeof navigator.permissions.query === "function") {
      const status = await navigator.permissions.query({
        name: "geolocation" as PermissionName,
      });
      return status.state === "granted";
    }
  } catch {
    /* ignore unsupported permissions API */
  }
  return false;
}

async function fetchLocalGpsFix(): Promise<StoredUserLocation | null> {
  try {
    let latitude: number;
    let longitude: number;
    if (Capacitor.isNativePlatform()) {
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 60_000,
      });
      latitude = pos.coords.latitude;
      longitude = pos.coords.longitude;
    } else if (typeof navigator !== "undefined" && navigator.geolocation) {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 10000,
          maximumAge: 60_000,
        });
      });
      latitude = pos.coords.latitude;
      longitude = pos.coords.longitude;
    } else {
      return null;
    }

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

    let payload: StoredUserLocation | null = null;
    try {
      const parsed = await reverseGeocode(latitude, longitude);
      const shortLabel = [parsed.area, parsed.city].filter(Boolean).join(", ");
      const readable = shortLabel || parsed.fullAddress || "";
      if (readable) {
        payload = {
          lat: latitude,
          lng: longitude,
          label: readable,
          address: parsed.fullAddress || readable,
          city: parsed.city,
          state: parsed.state,
          pincode: parsed.pincode,
          street: parsed.street,
          area: parsed.area,
          cachedAt: Date.now(),
        };
      }
    } catch {
      /* never overwrite a valid saved label with a literal placeholder */
    }
    if (!payload) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

type LocationContextValue = {
  location: StoredUserLocation | null;
  label: string;
  loading: boolean;
  refreshFromGps: () => Promise<void>;
  setManualLocation: (payload: StoredUserLocation) => void;
  applySavedAddress: (address: {
    label: string;
    lat?: number;
    lng?: number;
    city?: string;
    state?: string;
    pincode?: string;
    street?: string;
    area?: string;
    fullAddress?: string;
  }) => void;
};

const LocationContext = createContext<LocationContextValue | null>(null);

export function LocationProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<StoredUserLocation | null>(null);
  const [loading, setLoading] = useState(false);
  const bgRefreshingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const existing = loadStoredUserLocation();
      setLocation(existing);
      // Self-heal any cached coords that previously stored literal "Current location" / "GPS Pin ("
      if (
        existing &&
        Number.isFinite(existing.lat) &&
        Number.isFinite(existing.lng) &&
        !isReadableLocationLabel(existing.area) &&
        !isReadableLocationLabel(existing.city) &&
        !isReadableLocationLabel(existing.label)
      ) {
        void reverseGeocode(existing.lat, existing.lng)
          .then((parsed) => {
            if (cancelled) return;
            const shortLabel = [parsed.area, parsed.city].filter(Boolean).join(", ");
            const readable = shortLabel || parsed.fullAddress || "";
            if (!readable) return;
            const healed: StoredUserLocation = {
              lat: existing.lat,
              lng: existing.lng,
              label: readable,
              address: parsed.fullAddress || readable,
              city: parsed.city,
              state: parsed.state,
              pincode: parsed.pincode,
              street: parsed.street,
              area: parsed.area,
              cachedAt: Date.now(),
            };
            saveStoredUserLocation(healed);
            setLocation(healed);
            dispatchLocationChanged();
          })
          .catch(() => undefined);
      }
    });

    // Local-only background GPS refresher (every 2 mins; ZERO Firestore/backend DB writes)
    const runBackgroundRefresh = async (forceIfStaleMs: number) => {
      if (cancelled || bgRefreshingRef.current) return;
      const granted = await isGeolocationPermissionGranted();
      if (!granted || cancelled) return;
      const existing = loadStoredUserLocation();
      const hasReadable =
        Boolean(existing) &&
        (isReadableLocationLabel(existing?.area) ||
          isReadableLocationLabel(existing?.city) ||
          isReadableLocationLabel(existing?.label));
      if (
        hasReadable &&
        existing?.cachedAt &&
        Date.now() - existing.cachedAt < forceIfStaleMs
      ) {
        return;
      }
      bgRefreshingRef.current = true;
      try {
        const fresh = await fetchLocalGpsFix();
        if (!cancelled && fresh) {
          saveStoredUserLocation(fresh);
          setLocation(fresh);
          dispatchLocationChanged();
        }
      } finally {
        bgRefreshingRef.current = false;
      }
    };

    void runBackgroundRefresh(BACKGROUND_GPS_INTERVAL_MS);
    const intervalId = window.setInterval(() => {
      void runBackgroundRefresh(BACKGROUND_GPS_INTERVAL_MS - 10_000);
    }, BACKGROUND_GPS_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, []);

  const refreshFromGps = useCallback(async () => {
    if (!navigator.geolocation) throw new Error("Geolocation is not supported.");
    setLoading(true);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 20000,
        });
      });
      const { latitude, longitude } = pos.coords;
      const prev = loadStoredUserLocation();
      let payload: StoredUserLocation | null = null;
      try {
        const parsed = await reverseGeocode(latitude, longitude);
        const shortLabel = [parsed.area, parsed.city].filter(Boolean).join(", ");
        const readable = shortLabel || parsed.fullAddress || "";
        if (readable) {
          payload = {
            lat: latitude,
            lng: longitude,
            label: readable,
            address: parsed.fullAddress || readable,
            city: parsed.city,
            state: parsed.state,
            pincode: parsed.pincode,
            street: parsed.street,
            area: parsed.area,
            cachedAt: Date.now(),
          };
        }
      } catch {
        /* preserve previous valid label instead of replacing with literal "Current location" */
      }
      if (!payload) {
        if (
          prev &&
          (isReadableLocationLabel(prev.area) ||
            isReadableLocationLabel(prev.city) ||
            isReadableLocationLabel(prev.label))
        ) {
          const updated = { ...prev, lat: latitude, lng: longitude, cachedAt: Date.now() };
          saveStoredUserLocation(updated);
          setLocation(updated);
          dispatchLocationChanged();
          return;
        }
        throw new Error("Could not resolve your area name. Please try again or pick manually.");
      }
      saveStoredUserLocation(payload);
      setLocation(payload);
      dispatchLocationChanged();
    } finally {
      setLoading(false);
    }
  }, []);

  const setManualLocation = useCallback((payload: StoredUserLocation) => {
    const next = { ...payload, cachedAt: Date.now() };
    saveStoredUserLocation(next);
    setLocation(next);
    dispatchLocationChanged();
  }, []);

  const applySavedAddress = useCallback(
    (address: {
      label: string;
      lat?: number;
      lng?: number;
      city?: string;
      state?: string;
      pincode?: string;
      street?: string;
      area?: string;
      fullAddress?: string;
    }) => {
      const lat = Number(address.lat);
      const lng = Number(address.lng);
      const payload: StoredUserLocation = {
        lat: Number.isFinite(lat) ? lat : location?.lat ?? 0,
        lng: Number.isFinite(lng) ? lng : location?.lng ?? 0,
        label: address.label || address.fullAddress || "Saved address",
        address: address.fullAddress || address.label,
        city: address.city,
        state: address.state,
        pincode: address.pincode,
        street: address.street,
        area: address.area,
        cachedAt: Date.now(),
      };
      saveStoredUserLocation(payload);
      setLocation(payload);
      dispatchLocationChanged();
    },
    [location],
  );

  const label = useMemo(() => formatShortLocationLabel(location), [location]);

  const value = useMemo(
    () => ({
      location,
      label,
      loading,
      refreshFromGps,
      setManualLocation,
      applySavedAddress,
    }),
    [location, label, loading, refreshFromGps, setManualLocation, applySavedAddress],
  );

  return (
    <LocationContext.Provider value={value}>{children}</LocationContext.Provider>
  );
}

export function useLocation(): LocationContextValue {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error("useLocation must be used within LocationProvider");
  return ctx;
}
