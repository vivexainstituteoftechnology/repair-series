import { NextRequest } from "next/server";
import { fetchWithTimeout } from "@/lib/server/fetchWithTimeout";
import { apiOptions, jsonWithCors } from "@/lib/server/http";
import { createRouteLogger } from "@/lib/server/logger";
import { enforceRateLimit } from "@/lib/server/rateLimit";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

function getGoogleMapsKey(): string {
  return (
    process.env.GOOGLE_MAPS_SERVER_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    process.env.NEXT_PUBLIC_GOOGLE_GEOCODING_API_KEY ||
    ""
  ).trim();
}

function parseAddressComponents(result: {
  formatted_address?: string;
  address_components?: Array<{ long_name: string; types: string[] }>;
}) {
  const parts = result.address_components ?? [];
  const get = (type: string) =>
    parts.find((p) => p.types.includes(type))?.long_name ?? "";
  return {
    street: [get("street_number"), get("route")].filter(Boolean).join(" "),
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

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    bucket: "maps-autocomplete",
    limit: 60,
    windowMs: 60_000,
  });
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  const q = String(searchParams.get("q") || "").trim();

  if (!q || q.length < 2) {
    return jsonWithCors(req, { predictions: [] });
  }

  const apiKey = getGoogleMapsKey();
  if (!apiKey) {
    return jsonWithCors(req, {
      predictions: [],
      code: "MAPS_NOT_CONFIGURED",
      error: "Google Maps API key is not configured.",
    });
  }

  const log = createRouteLogger("/api/maps/autocomplete", req.headers.get("x-request-id"));
  try {
    const placesUrl = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(
      q,
    )}&components=country:in&key=${apiKey}`;
    const res = await fetchWithTimeout(placesUrl, { timeoutMs: 7_000 });
    const data = await res.json();

    if (data.status === "OK" && Array.isArray(data.predictions)) {
      const predictions = data.predictions.map((p: {
        place_id: string;
        description: string;
        structured_formatting?: { main_text?: string; secondary_text?: string };
      }) => ({
        placeId: p.place_id,
        description: p.description,
        mainText: p.structured_formatting?.main_text || p.description,
        secondaryText: p.structured_formatting?.secondary_text || "",
      }));
      log.info("Autocomplete OK", { meta: { count: predictions.length, qLen: q.length } });
      const response = jsonWithCors(req, { predictions }, { status: 200 });
      response.headers.set("Cache-Control", "private, max-age=30, stale-while-revalidate=60");
      response.headers.set("x-request-id", log.requestId);
      return response;
    }

    // Google-only fallback: use Google Geocoding API when Places Autocomplete returns zero results or lacks Places permission
    const geocodeUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
      q,
    )}&components=country:IN&key=${apiKey}`;
    const geoRes = await fetchWithTimeout(geocodeUrl, { timeoutMs: 7_000 });
    const geoData = await geoRes.json();

    if (geoData.status === "OK" && Array.isArray(geoData.results)) {
      const predictions = geoData.results.slice(0, 5).map((item: {
        place_id?: string;
        formatted_address?: string;
        geometry?: { location?: { lat?: number; lng?: number } };
        address_components?: Array<{ long_name: string; types: string[] }>;
      }) => {
        const parsed = parseAddressComponents(item);
        const formatted = item.formatted_address || q;
        return {
          placeId: String(item.place_id || formatted),
          description: formatted,
          mainText: formatted.split(",")[0] || formatted,
          secondaryText: [parsed.city, parsed.state].filter(Boolean).join(", "),
          lat: item.geometry?.location?.lat != null ? Number(item.geometry.location.lat) : undefined,
          lng: item.geometry?.location?.lng != null ? Number(item.geometry.location.lng) : undefined,
          details: parsed,
        };
      });
      return jsonWithCors(req, { predictions });
    }

    return jsonWithCors(req, {
      predictions: [],
      code: data.status || geoData.status || "ZERO_RESULTS",
    });
  } catch (err) {
    console.warn("Google Maps Autocomplete request failed:", err);
    return jsonWithCors(req, {
      predictions: [],
      code: "MAPS_UNAVAILABLE",
      error: "Google Maps service temporarily unavailable.",
    });
  }
}
