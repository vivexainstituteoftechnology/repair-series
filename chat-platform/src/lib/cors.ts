import { NextRequest, NextResponse } from "next/server";

const STATIC_ALLOWED = [
  "http://127.0.0.1:3000",
  "http://localhost:3000",
  "http://127.0.0.1:3100",
  "http://localhost:3100",
  "http://127.0.0.1:5173",
  "http://localhost:5173",
  "http://127.0.0.1:8081",
  "http://localhost:8081",
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
  "ionic://localhost",
  "https://www.repairseries.in",
  "https://repairseries.in",
  "https://rpanel.repairseries.in",
];

function extraAllowed(): string[] {
  return String(process.env.CHAT_ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function corsHeaders(req: NextRequest): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  const reqHeaders = String(req.headers.get("access-control-request-headers") || "").trim();
  const allowed = origin && (STATIC_ALLOWED.includes(origin) || extraAllowed().includes(origin));

  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": reqHeaders
      ? `Authorization, Content-Type, Accept, X-Chat-Signature, ${reqHeaders}`
      : "Authorization, Content-Type, Accept, X-Chat-Signature",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin, Access-Control-Request-Headers",
  };
  if (allowed) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

export function chatOptions(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req) });
}

export function jsonCors(req: NextRequest, body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: corsHeaders(req) });
}
