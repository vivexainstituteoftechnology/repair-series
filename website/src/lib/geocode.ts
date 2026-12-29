const memoryCache = new Map<string, { lat: number; lng: number }>();

export type ReverseGeocodeResult = {
  street: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
  fullAddress: string;
};

export type PlaceResolutionResult = ReverseGeocodeResult & {
  lat: number;
  lng: number;
};

function cacheKey(text: string) {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

function getClientGoogleMapsKey(): string {
  return (
    process.env.NEXT_PUBLIC_GOOGLE_GEOCODING_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    ""
  ).trim();
}

function parseAddressComponents(result: {
  formatted_address?: string;
  address_components?: Array<{ long_name: string; types: string[] }>;
}): ReverseGeocodeResult {
  const parts = result.address_components ?? [];
  const get = (type: string) =>
    parts.find((p) => p.types.includes(type))?.long_name ?? "";
  return {
    street: [get("street_number"), get("subpremise"), get("premise"), get("route")]
      .filter(Boolean)
      .join(" "),
    area:
      get("sublocality_level_2") ||
      get("sublocality_level_1") ||
      get("sublocality") ||
      get("neighborhood") ||
      get("locality"),
    city: get("locality") || get("administrative_area_level_2"),
    state: get("administrative_area_level_1"),
    pincode: get("postal_code"),
    fullAddress: result.formatted_address ?? "",
  };
}

async function geocodeGoogleDirect(address: string, apiKey: string) {
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
    address,
  )}&components=country:IN&key=${apiKey}`;
  const res = await fetch(url);
  const data = await res.json();
  if (data.status !== "OK" && data.status !== "ZERO_RESULTS") {
    throw new Error(data.error_message || `Google Geocoding: ${data.status || "error"}`);
  }
  if (!data.results?.length) throw new Error("Address not found.");
  const loc = data.results[0].geometry.location;
  const lat = Number(loc.lat);
  const lng = Number(loc.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error("Invalid coordinates from Google Maps.");
  }
  return { lat, lng };
}

export async function resolveGooglePlaceById(
  placeId: string,
): Promise<PlaceResolutionResult> {
  const res = await fetch(`/api/maps/geocode?placeId=${encodeURIComponent(placeId)}`);
  const data = await res.json();
  if (!res.ok || !Number.isFinite(Number(data?.lat)) || !Number.isFinite(Number(data?.lng))) {
    throw new Error(data?.error || "Could not resolve selected Google Maps place.");
  }
  return {
    lat: Number(data.lat),
    lng: Number(data.lng),
    street: String(data.street ?? ""),
    area: String(data.area ?? ""),
    city: String(data.city ?? ""),
    state: String(data.state ?? ""),
    pincode: String(data.pincode ?? ""),
    fullAddress: String(data.fullAddress ?? ""),
  };
}

export async function geocodeAddressString(addressText: string) {
  const q = addressText.trim();
  if (!q) throw new Error("Cannot geocode an empty address.");
  const key = cacheKey(q);
  if (memoryCache.has(key)) return memoryCache.get(key)!;

  if (typeof window !== "undefined") {
    try {
      const res = await fetch(`/api/maps/geocode?address=${encodeURIComponent(q)}`);
      if (res.ok) {
        const data = await res.json();
        const lat = Number(data?.lat);
        const lng = Number(data?.lng);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          const result = { lat, lng };
          memoryCache.set(key, result);
          return result;
        }
      }
    } catch {
      // Fallback to direct Google key below if configured
    }
  }

  const googleKey = getClientGoogleMapsKey();
  if (!googleKey) {
    throw new Error("Google Maps Geocoding is unavailable. Please verify configuration.");
  }

  const result = await geocodeGoogleDirect(q, googleKey);
  memoryCache.set(key, result);
  return result;
}

export async function reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResult> {
  if (typeof window !== "undefined") {
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 7000);
      const res = await fetch(`/api/maps/geocode?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`, {
        signal: ctrl.signal,
      }).finally(() => window.clearTimeout(timer));
      if (res.ok) {
        const data = await res.json();
        if (data?.fullAddress || data?.city || data?.area) {
          return {
            street: String(data.street ?? ""),
            area: String(data.area ?? ""),
            city: String(data.city ?? ""),
            state: String(data.state ?? ""),
            pincode: String(data.pincode ?? ""),
            fullAddress: String(data.fullAddress ?? ""),
          };
        }
      }
    } catch {
      // Fallback to direct Google key below if configured
    }
  }

  const googleKey = getClientGoogleMapsKey();
  if (googleKey) {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${googleKey}`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.status === "OK" && data.results?.[0]) {
      return parseAddressComponents(data.results[0]);
    }
    if (data.error_message) {
      throw new Error(data.error_message);
    }
  }

  throw new Error("Reverse geocoding unavailable for this location.");
}
