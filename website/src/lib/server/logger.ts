import crypto from "node:crypto";

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface StructuredLogPayload {
  timestamp?: string;
  level: LogLevel;
  requestId?: string;
  route?: string;
  uid?: string | null;
  durationMs?: number;
  errorCode?: string | null;
  message: string;
  meta?: Record<string, unknown>;
}

const SECRET_KEY_RE = /secret|token|password|authorization|private.?key|api.?key|cookie/i;

function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SECRET_KEY_RE.test(k)) {
      out[k] = "[REDACTED]";
      continue;
    }
    if (typeof v === "string" && v.length > 500) {
      out[k] = `${v.slice(0, 500)}…`;
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function makeRequestId(headerValue?: string | null): string {
  const clean = String(headerValue || "").trim();
  if (clean && clean.length <= 64 && /^[a-zA-Z0-9._-]+$/.test(clean)) {
    return clean;
  }
  return crypto.randomUUID().slice(0, 12);
}

export function logEvent(payload: StructuredLogPayload): void {
  const entry = {
    timestamp: payload.timestamp || new Date().toISOString(),
    level: payload.level,
    requestId: payload.requestId || "sys",
    route: payload.route || "unknown",
    uid: payload.uid ?? null,
    durationMs: payload.durationMs != null ? Math.round(payload.durationMs) : undefined,
    errorCode: payload.errorCode ?? undefined,
    message: String(payload.message || "").slice(0, 600),
    ...(payload.meta ? { meta: sanitizeMeta(payload.meta) } : {}),
  };

  const line = JSON.stringify(entry);
  if (payload.level === "error") {
    console.error(line);
  } else if (payload.level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function createRouteLogger(route: string, requestIdHeader?: string | null) {
  const requestId = makeRequestId(requestIdHeader);
  const startedAt = Date.now();
  return {
    requestId,
    info(message: string, extra?: Omit<StructuredLogPayload, "level" | "message" | "route" | "requestId">) {
      logEvent({
        level: "info",
        route,
        requestId,
        durationMs: extra?.durationMs ?? Date.now() - startedAt,
        message,
        ...extra,
      });
    },
    warn(message: string, extra?: Omit<StructuredLogPayload, "level" | "message" | "route" | "requestId">) {
      logEvent({
        level: "warn",
        route,
        requestId,
        durationMs: extra?.durationMs ?? Date.now() - startedAt,
        message,
        ...extra,
      });
    },
    error(message: string, extra?: Omit<StructuredLogPayload, "level" | "message" | "route" | "requestId">) {
      logEvent({
        level: "error",
        route,
        requestId,
        durationMs: extra?.durationMs ?? Date.now() - startedAt,
        message,
        ...extra,
      });
    },
  };
}
