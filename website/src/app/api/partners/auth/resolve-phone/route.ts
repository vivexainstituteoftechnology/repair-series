import { NextRequest } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rateLimit";
import {
  ensurePartnerFirebaseUser,
  findTechnicianByIdentifier,
} from "@/lib/server/partner-auth";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Resolves a verified Firebase Phone Auth ID token (from @react-native-firebase/auth)
 * to an existing partner technician record (minting a custom token for its UID) or
 * signals `isNewPartner: true` so the partner can complete passwordless registration.
 */
export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    bucket: "partner-auth-resolve-phone",
    limit: 20,
    windowMs: 10 * 60_000,
  });
  if (limited) return limited;

  try {
    const body = (await req.json().catch(() => ({}))) as { idToken?: string };
    const idToken = String(body.idToken || "").trim();
    if (!idToken) {
      return jsonWithCors(
        req,
        { error: "Verified phone ID token is required." },
        { status: 400 },
      );
    }

    const adminAuth = await getAdminAuth();
    const decoded = await adminAuth.verifyIdToken(idToken);
    const phoneNumber = String(decoded.phone_number || "").trim();
    if (!phoneNumber) {
      return jsonWithCors(
        req,
        { error: "Token is missing a verified mobile number.", code: "PHONE_REQUIRED" },
        { status: 400 },
      );
    }

    const db = getAdminDb();
    const rec = await findTechnicianByIdentifier(db, phoneNumber);
    if (!rec) {
      const customToken = await adminAuth.createCustomToken(decoded.uid, {
        role: "technician",
        phoneNumber,
      });
      return jsonWithCors(req, {
        ok: true,
        isNewPartner: true,
        uid: decoded.uid,
        phoneNumber,
        customToken,
      });
    }

    await ensurePartnerFirebaseUser(adminAuth, rec.id, rec.data);
    const customToken = await adminAuth.createCustomToken(rec.id, {
      role: "technician",
      phoneNumber,
    });

    return jsonWithCors(req, {
      ok: true,
      isNewPartner: false,
      uid: rec.id,
      phoneNumber,
      customToken,
      verificationStatus: String(
        rec.data.accountStatus || rec.data.verificationStatus || "",
      ),
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not verify partner phone identity.") },
      { status },
    );
  }
}
