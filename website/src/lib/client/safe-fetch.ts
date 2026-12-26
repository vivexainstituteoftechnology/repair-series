"use client";

/**
 * Browser fetch wrapper with:
 * - Strict AbortController timeout (default 12s)
 * - In-flight GET request deduplication (prevents duplicate concurrent fetches)
 * - Idempotency-Key support for state-changing mutations
 */
const inFlightGets = new Map<string, Promise<Response>>();

export type ClientFetchOptions = RequestInit & {
  timeoutMs?: number;
  dedupe?: boolean;
  idempotencyKey?: string;
};

export function createIdempotencyKey(prefix = "rs"): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

export async function safeFetch(
  input: string,
  init: ClientFetchOptions = {},
): Promise<Response> {
  const {
    timeoutMs = 12_000,
    dedupe = true,
    idempotencyKey,
    signal: callerSignal,
    headers: rawHeaders,
    ...rest
  } = init;

  const method = String(rest.method || "GET").toUpperCase();
  const headers = new Headers(rawHeaders || {});
  if (idempotencyKey && !headers.has("Idempotency-Key")) {
    headers.set("Idempotency-Key", idempotencyKey);
  }

  // Deduplicate identical concurrent GET requests
  if (method === "GET" && dedupe && !callerSignal) {
    const existing = inFlightGets.get(input);
    if (existing) {
      return existing.then((r) => r.clone());
    }
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, Math.max(500, timeoutMs));

  const onCallerAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) {
      clearTimeout(timer);
      throw Object.assign(new Error("Request aborted"), { name: "AbortError" });
    }
    callerSignal.addEventListener("abort", onCallerAbort, { once: true });
  }

  const promise = fetch(input, { ...rest, method, headers, signal: controller.signal })
    .catch((err) => {
      if (timedOut) {
        throw Object.assign(new Error(`Request timed out after ${timeoutMs}ms`), {
          name: "TimeoutError",
          code: "CLIENT_TIMEOUT",
        });
      }
      throw err;
    })
    .finally(() => {
      clearTimeout(timer);
      if (callerSignal) callerSignal.removeEventListener("abort", onCallerAbort);
      if (method === "GET") inFlightGets.delete(input);
    });

  if (method === "GET" && dedupe && !callerSignal) {
    inFlightGets.set(input, promise);
    return promise.then((r) => r.clone());
  }

  return promise;
}
