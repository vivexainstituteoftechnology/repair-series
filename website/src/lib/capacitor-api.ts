"use client";

import { Capacitor, CapacitorHttp } from "@capacitor/core";

export const PRODUCTION_API_ORIGIN = (
  process.env.NEXT_PUBLIC_API_URL || "https://www.repairseries.in"
).replace(/\/$/, "");

export function resolveMobileApiUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const clean = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
    const currentOrigin = window.location?.origin || "";
    if (/^https?:\/\/(www\.)?repairseries\.in/i.test(currentOrigin)) {
      return `${currentOrigin}${clean}`;
    }
    return `${PRODUCTION_API_ORIGIN}${clean}`;
  }
  return clean;
}

function normalizeHeaders(raw?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  if (raw instanceof Headers) {
    raw.forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }
  if (Array.isArray(raw)) {
    for (const [k, v] of raw) out[k] = v;
    return out;
  }
  for (const [k, v] of Object.entries(raw)) {
    if (v != null) out[k] = String(v);
  }
  return out;
}

function toResponseBody(data: unknown): string {
  if (data == null) return "";
  if (typeof data === "string") return data;
  try {
    return JSON.stringify(data);
  } catch {
    return String(data);
  }
}

/**
 * Performs HTTP requests via native OS CapacitorHttp when running inside Capacitor Android/iOS.
 * Eliminates WebView CORS issues while returning a standard Fetch API Response.
 */
export async function nativeSafeFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
  origFetch: typeof fetch = window.fetch.bind(window),
): Promise<Response> {
  const rawUrl =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  const targetUrl = rawUrl.startsWith("/api/")
    ? resolveMobileApiUrl(rawUrl)
    : rawUrl;

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new Error(
      "You're currently offline. Please check your internet connection and try again.",
    );
  }

  const isNative = typeof window !== "undefined" && Capacitor.isNativePlatform();
  const isTargetApi =
    rawUrl.startsWith("/api/") ||
    /^https?:\/\/([^/]+\.)?repairseries\.in\/api\//i.test(targetUrl);

  // Skip CapacitorHttp for FormData uploads (multipart boundary handling works best via WebView fetch)
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;

  if (isNative && isTargetApi && !isFormData) {
    const headers = normalizeHeaders(init?.headers);
    const method = String(init?.method || "GET").toUpperCase();
    let payload: unknown = undefined;

    if (init?.body != null) {
      if (typeof init.body === "string") {
        try {
          payload = JSON.parse(init.body);
          if (!headers["Content-Type"] && !headers["content-type"]) {
            headers["Content-Type"] = "application/json";
          }
        } catch {
          payload = init.body;
        }
      } else {
        payload = init.body;
      }
    }

    try {
      const res = await CapacitorHttp.request({
        url: targetUrl,
        method,
        headers,
        data: payload,
        connectTimeout: 10_000,
        readTimeout: 15_000,
      });

      const bodyString = res.status === 204 ? null : toResponseBody(res.data);
      const respHeaders = new Headers();
      if (res.headers) {
        for (const [k, v] of Object.entries(res.headers)) {
          if (v != null) respHeaders.set(k, String(v));
        }
      }
      if (!respHeaders.has("content-type")) {
        respHeaders.set("content-type", "application/json");
      }

      return new Response(bodyString, {
        status: res.status || 500,
        headers: respHeaders,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || "");
      if (/offline|network|unreachable|dns|connect|timed out/i.test(msg)) {
        throw new Error(
          "Network connection error while contacting Repair Series server. Please check your internet and try again.",
        );
      }
      throw new Error(
        msg || "Unable to connect to Repair Series server. Please try again.",
      );
    }
  }

  return origFetch(targetUrl, init);
}
