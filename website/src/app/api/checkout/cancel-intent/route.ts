import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { createRouteLogger } from "@/lib/server/logger";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Marks a PENDING_PAYMENT checkoutIntent as CANCELLED or FAILED when the customer
 * dismisses Razorpay or payment fails. Never touches COMPLETED intents or creates bookings.
 */
export async function POST(req: NextRequest) {
  const log = createRouteLogger("/api/checkout/cancel-intent", req.headers.get("x-request-id"));
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      intentId?: string;
      status?: "CANCELLED" | "FAILED";
      reason?: string;
    };

    const intentId = String(body.intentId || "").trim();
    if (!intentId) {
      return jsonWithCors(req, { error: "Missing intentId" }, { status: 400 });
    }

    const nextStatus = body.status === "FAILED" ? "FAILED" : "CANCELLED";
    const reason = String(body.reason || "").trim().slice(0, 240);

    const db = getAdminDb();
    const ref = db.doc(`checkoutIntents/${intentId}`);
    let updated = false;

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const data = (snap.data() || {}) as Record<string, unknown>;
      if (String(data.customerId || "") !== caller.uid && caller.role !== "admin") {
        throw Object.assign(new Error("Forbidden"), { status: 403 });
      }
      if (String(data.status || "") !== "PENDING_PAYMENT") {
        return;
      }
      tx.update(ref, {
        status: nextStatus,
        ...(reason ? { failureReason: reason } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
      updated = true;
    });

    log.info("checkout_intent_closed", {
      uid: caller.uid,
      meta: { intentId, nextStatus, updated },
    });

    return jsonWithCors(req, { ok: true, updated, status: nextStatus });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not update checkout intent") },
      { status },
    );
  }
}
