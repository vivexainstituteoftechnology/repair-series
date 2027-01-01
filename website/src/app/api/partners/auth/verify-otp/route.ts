import { NextRequest } from "next/server";
import { apiOptions, jsonWithCors } from "@/lib/server/http";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  return jsonWithCors(
    req,
    {
      ok: false,
      code: "PHONE_OTP_ONLY",
      error:
        "Partner login uses Phone SMS OTP only. Email OTP verification is disabled — please update your Repair Series Partner app.",
    },
    { status: 410 },
  );
}
