import { NextRequest } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rateLimit";
import { verifyPartnerLoginEmailOtp } from "@/lib/server/partner-auth";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    bucket: "partner-auth-verify-otp",
    limit: 12,
    windowMs: 10 * 60_000,
  });
  if (limited) return limited;

  try {
    const body = (await req.json().catch(() => ({}))) as {
      identifier?: string;
      phoneOrEmail?: string;
      otp?: string;
    };
    const identifier = String(body.identifier || body.phoneOrEmail || "").trim();
    const otp = String(body.otp || "").trim();
    if (!identifier || !otp) {
      return jsonWithCors(req, { error: "Identifier and OTP are required." }, { status: 400 });
    }

    const result = await verifyPartnerLoginEmailOtp(
      getAdminDb(),
      await getAdminAuth(),
      identifier,
      otp,
    );

    return jsonWithCors(req, {
      ok: true,
      uid: result.uid,
      customToken: result.customToken,
      verificationStatus: String(
        result.partnerData.accountStatus ||
          result.partnerData.verificationStatus ||
          "",
      ),
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "OTP verification failed") },
      { status },
    );
  }
}
