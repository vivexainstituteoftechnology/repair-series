import { NextRequest } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rateLimit";
import {
  ensurePartnerFirebaseUser,
  findTechnicianByIdentifier,
  verifyFirebaseEmailPassword,
} from "@/lib/server/partner-auth";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    bucket: "partner-auth-login",
    limit: 10,
    windowMs: 10 * 60_000,
  });
  if (limited) return limited;

  try {
    const body = (await req.json().catch(() => ({}))) as {
      identifier?: string;
      phoneOrEmail?: string;
      password?: string;
    };
    const identifier = String(body.identifier || body.phoneOrEmail || "").trim();
    const password = String(body.password || "");

    if (!identifier || !password) {
      return jsonWithCors(
        req,
        { error: "Enter your mobile number or email and password." },
        { status: 400 },
      );
    }

    const db = getAdminDb();
    const adminAuth = await getAdminAuth();
    const rec = await findTechnicianByIdentifier(db, identifier);

    const directEmail =
      rec?.data.email ||
      (rec?.data.kyc as { personal?: { email?: string } } | undefined)?.personal?.email ||
      (identifier.includes("@") ? identifier : "");
    const cleanEmail = String(directEmail || "").trim().toLowerCase();

    if (!cleanEmail) {
      return jsonWithCors(
        req,
        {
          error:
            "This mobile account does not have an email/password configured yet. Contact Partner Support or register with your email.",
          code: "PASSWORD_NOT_SET",
        },
        { status: 409 },
      );
    }

    const verified = await verifyFirebaseEmailPassword(cleanEmail, password);
    if (!verified) {
      return jsonWithCors(
        req,
        { error: "Incorrect credentials. Please check your phone/email and password." },
        { status: 401 },
      );
    }

    const targetUid = rec?.id || verified.localId;
    if (rec) {
      await ensurePartnerFirebaseUser(adminAuth, rec.id, rec.data);
    }
    const customToken = await adminAuth.createCustomToken(targetUid);
    const partnerStatus = String(
      rec?.data.accountStatus || rec?.data.verificationStatus || rec?.data.status || "",
    );

    return jsonWithCors(req, {
      ok: true,
      uid: targetUid,
      customToken,
      verificationStatus: partnerStatus,
      hasPartnerProfile: Boolean(rec),
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Unable to sign in") },
      { status },
    );
  }
}
