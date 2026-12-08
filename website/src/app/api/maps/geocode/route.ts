import { NextRequest } from "next/server";
import { apiOptions, jsonWithCors } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rateLimit";

export const runtime = "nodejs";

type AddressComponent = {
  long_name: string;
  short_name?: string;
  types: string[];
};

type GoogleGeocodeResult = {
  place_id?: string;
  formatted_address?: string;
  address_components?: AddressComponent[];
  geometry?: {
    location?: {
      lat?: number;
      lng?: number;
    };
  };
};

function getGoogleMapsKey(): string {
  return (
    process.env.GOOGLE_MAPS_SERVER_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_GEOCODING_API_KEY ||
    ""
  ).trim();
}

function parseAddressComponents(result: GoogleGeocodeResult) {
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

async function resolveWithGoogleMaps(params: {
  placeId?: string;
  address?: string;
  lat?: number;
  lng?: number;
}) {
  const apiKey = getGoogleMapsKey();
  if (!apiKey) {
    return {
      status: 503,
      body: {
        error: "Google Maps Geocoding API key is not configured on the server.",
        code: "MAPS_NOT_CONFIGURED",
      },
    };
  }

  if (params.placeId) {
    const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(
      params.placeId,
    )}&fields=geometry,formatted_address,address_components,name,place_id&key=${apiKey}`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.status === "OK" && data.result?.geometry?.location) {
      const lat = Number(data.result.geometry.location.lat);
      const lng = Number(data.result.geometry.location.lng);
      return {
        status: 200,
        body: {
          lat,
          lng,
          placeId: data.result.place_id || params.placeId,
          ...parseAddressComponents(data.result),
        },
      };
    }
    return {
      status: data.status === "ZERO_RESULTS" ? 404 : 502,
      body: {
        error: data.error_message || `Google Place Details: ${data.status || "error"}`,
        code: data.status || "MAPS_ERROR",
      },
    };
  }

  if (
    typeof params.lat === "number" &&
    typeof params.lng === "number" &&
    Number.isFinite(params.lat) &&
    Number.isFinite(params.lng)
  ) {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${params.lat},${params.lng}&key=${apiKey}`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.status === "OK" && data.results?.[0]) {
      const first = data.results[0] as GoogleGeocodeResult;
      const loc = first.geometry?.location;
      return {
        status: 200,
        body: {
          lat: Number(loc?.lat ?? params.lat),
          lng: Number(loc?.lng ?? params.lng),
          placeId: first.place_id,
          ...parseAddressComponents(first),
        },
      };
    }
    return {
      status: data.status === "ZERO_RESULTS" ? 404 : 502,
      body: {
        error: data.error_message || `Google Reverse Geocoding: ${data.status || "error"}`,
        code: data.status || "MAPS_ERROR",
      },
    };
  }

  if (params.address && params.address.trim()) {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
      params.address.trim(),
    )}&components=country:IN&key=${apiKey}`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.status === "OK" && data.results?.[0]?.geometry?.location) {
      const first = data.results[0] as GoogleGeocodeResult;
      const lat = Number(first.geometry?.location?.lat);
      const lng = Number(first.geometry?.location?.lng);
      return {
        status: 200,
        body: {
          lat,
          lng,
          placeId: first.place_id,
          ...parseAddressComponents(first),
        },
      };
    }
    return {
      status: data.status === "ZERO_RESULTS" ? 404 : 502,
      body: {
        error: data.error_message || `Google Geocoding: ${data.status || "Address not found."}`,
        code: data.status || "MAPS_ERROR",
      },
    };
  }

  return {
    status: 400,
    body: {
      error: "Provide placeId, address, or lat & lng coordinates.",
      code: "INVALID_QUERY",
    },
  };
}

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    bucket: "maps-geocode",
    limit: 60,
    windowMs: 60_000,
  });
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  const placeId = String(searchParams.get("placeId") || "").trim() || undefined;
  const address =
    String(searchParams.get("address") || searchParams.get("q") || "").trim() || undefined;
  const rawLat = searchParams.get("lat");
  const rawLng = searchParams.get("lng");
  const lat = rawLat != null && rawLat !== "" ? Number(rawLat) : undefined;
  const lng = rawLng != null && rawLng !== "" ? Number(rawLng) : undefined;

  const result = await resolveWithGoogleMaps({ placeId, address, lat, lng });
  return jsonWithCors(req, result.body, { status: result.status });
}

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    bucket: "maps-geocode",
    limit: 60,
    windowMs: 60_000,
  });
  if (limited) return limited;

  let payload: Record<string, unknown> = {};
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonWithCors(req, { error: "Invalid JSON payload." }, { status: 400 });
  }
  const placeId = typeof payload.placeId === "string" ? payload.placeId.trim() : undefined;
  const address =
    typeof payload.address === "string"
      ? payload.address.trim()
      : typeof payload.q === "string"
        ? payload.q.trim()
        : undefined;
  const lat = payload.lat != null ? Number(payload.lat) : undefined;
  const lng = payload.lng != null ? Number(payload.lng) : undefined;

  const result = await resolveWithGoogleMaps({ placeId, address, lat, lng });
  return jsonWithCors(req, result.body, { status: result.status });
}
