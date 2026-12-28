import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { createRouteLogger } from "@/lib/server/logger";
import { assertRazorpayApiConfigured } from "@/lib/payments/razorpay";
import { normalizeRazorpayContact } from "@/lib/payments/prefill";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/** Public launch payload for hosted Razorpay checkout (short-lived token). */
export async function GET(req: NextRequest) {
  const log = createRouteLogger("/api/partners/wallet/pay/checkout", req.headers.get("x-request-id"));
  try {
    const token = String(req.nextUrl.searchParams.get("token") || "").trim();
    if (!token) {
      return jsonWithCors(req, { error: "Missing token" }, { status: 400 });
    }

    const { keyId } = assertRazorpayApiConfigured();

    const db = getAdminDb();
    const q = await db
      .collection("partnerWalletPayments")
      .where("checkoutToken", "==", token)
      .limit(1)
      .get();
    if (q.empty) {
      return jsonWithCors(req, { error: "Invalid or expired checkout" }, { status: 404 });
    }
    const doc = q.docs[0]!;
    const data = doc.data() || {};
    if (String(data.status) === "PAID") {
      return jsonWithCors(req, { ok: true, alreadyPaid: true, paymentIntentId: doc.id });
    }
    const exp = data.checkoutTokenExpiresAt?.toDate?.() as Date | undefined;
    if (exp && exp.getTime() < Date.now()) {
      return jsonWithCors(req, { error: "Checkout expired — open Pay Now again" }, { status: 410 });
    }

    const partnerId = String(data.partnerId || "").trim();
    let partnerMeta = { name: "", contact: "", email: "" };
    if (partnerId) {
      const techSnap = await db.doc(`technicians/${partnerId}`).get().catch(() => null);
      if (techSnap?.exists) {
        const tech = (techSnap.data() || {}) as Record<string, unknown>;
        partnerMeta = {
          name: String(tech.name || tech.fullName || "").trim(),
          contact: normalizeRazorpayContact(tech.phone || tech.phoneNumber || tech.mobile || ""),
          email: String(tech.email || "").trim(),
        };
      }
    }

    const res = jsonWithCors(req, {
      ok: true,
      paymentIntentId: doc.id,
      orderId: String(data.razorpayOrderId || ""),
      amountPaise: Math.round(Number(data.amountPaise) || 0),
      keyId,
      partnerId,
      partner: partnerMeta,
    });
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    const code = String((err as { code?: string })?.code || "WALLET_CHECKOUT_ERROR");
    log.error("Wallet checkout payload failed", {
      errorCode: code,
      meta: { status, reason: String((err as Error)?.message || err).slice(0, 200) },
    });
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Checkout unavailable"), code },
      { status },
    );
  }
}
