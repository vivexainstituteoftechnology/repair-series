import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rateLimit";
import { sendPartnerLoginEmailOtp } from "@/lib/server/partner-auth";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    bucket: "partner-auth-send-otp",
    limit: 6,
    windowMs: 10 * 60_000,
  });
  if (limited) return limited;

  try {
    const body = (await req.json().catch(() => ({}))) as {
      identifier?: string;
      phoneOrEmail?: string;
    };
    const identifier = String(body.identifier || body.phoneOrEmail || "").trim();
    if (!identifier) {
      return jsonWithCors(
        req,
        { error: "Enter your registered mobile number or email." },
        { status: 400 },
      );
    }

    const result = await sendPartnerLoginEmailOtp(getAdminDb(), identifier);
    return jsonWithCors(req, {
      ok: true,
      maskedEmail: result.maskedEmail,
      cooldownSeconds: result.cooldownSeconds,
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not send login OTP") },
      { status },
    );
  }
}
