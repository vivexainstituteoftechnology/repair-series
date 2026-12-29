import { NextRequest } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { createRouteLogger } from "@/lib/server/logger";
import { assertRazorpayApiConfigured, createRazorpayOrder } from "@/lib/payments/razorpay";
import {
  CHECKOUT_INTENT_TTL_MS,
  buildOnlineCheckoutIntentData,
  type CheckoutIntentCartItemInput,
} from "@/lib/checkout/online-intent";
import type { BookingDraft } from "@/lib/booking/types";

export const runtime = "nodejs";
export const maxDuration = 25;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Payment-First Online Checkout initializer.
 * Validates cart, slot availability, coupon, and v3 pricing in one call,
 * creates a Razorpay order + temporary checkoutIntents/{intentId} doc (30-min TTL),
 * and returns immediately so Razorpay Checkout opens without creating bookings first.
 */
export async function POST(req: NextRequest) {
  const log = createRouteLogger("/api/checkout/init-online", req.headers.get("x-request-id"));
  try {
    const caller = await requireApiCaller(req);
    if (caller.role === "internal") {
      return jsonWithCors(req, { error: "Not allowed" }, { status: 403 });
    }
    assertRazorpayApiConfigured();

    const body = (await req.json().catch(() => ({}))) as {
      items?: CheckoutIntentCartItemInput[];
      draft?: BookingDraft;
      promoCode?: string;
      notes?: string;
      preferredTechnicianIds?: string[];
      customerName?: string;
      customerPhone?: string;
      customerEmail?: string;
    };

    if (!Array.isArray(body.items) || body.items.length === 0 || !body.draft) {
      return jsonWithCors(req, { error: "Missing cart items or booking draft." }, { status: 400 });
    }

    const db = getAdminDb();
    const intentRef = db.collection("checkoutIntents").doc();
    const intentId = intentRef.id;

    const built = await buildOnlineCheckoutIntentData(db, {
      intentId,
      customerId: caller.uid,
      customerName: body.customerName,
      customerPhone: body.customerPhone,
      customerEmail: body.customerEmail,
      items: body.items,
      draft: body.draft,
      promoCode: body.promoCode,
      notes: body.notes,
    });

    const order = await createRazorpayOrder({
      amountPaise: built.amountPaise,
      receipt: `ci_${intentId.slice(0, 32)}`,
      notes: {
        intentId,
        purpose: "checkout_intent",
        customerId: caller.uid,
      },
    });

    const preferredTechnicianIds = Array.isArray(body.preferredTechnicianIds)
      ? body.preferredTechnicianIds.map((id) => String(id || "").trim()).filter(Boolean).slice(0, 5)
      : [];

    const expiresAt = Timestamp.fromMillis(Date.now() + CHECKOUT_INTENT_TTL_MS);
    await intentRef.set({
      intentId,
      status: "PENDING_PAYMENT",
      customerId: built.customerId,
      customerName: built.customerName,
      customerPhone: built.customerPhone,
      customerEmail: built.customerEmail,
      amountPaise: built.amountPaise,
      currency: "INR",
      razorpayOrderId: order.orderId,
      summaryName: built.summaryName,
      scheduledDate: built.scheduledDate,
      scheduledTime: built.scheduledTime,
      savedAddress: built.savedAddress,
      promoCode: built.promoCode,
      ...(preferredTechnicianIds.length ? { preferredTechnicianIds } : {}),
      lines: built.lines,
      expiresAt,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const description = `Repair Series · ${built.summaryName}`.slice(0, 120);
    log.info("checkout_intent_created", {
      uid: caller.uid,
      meta: {
        intentId,
        orderId: order.orderId,
        amountPaise: built.amountPaise,
        lineCount: built.lines.length,
      },
    });

    return jsonWithCors(req, {
      ok: true,
      intentId,
      orderId: order.orderId,
      razorpayOrderId: order.orderId,
      amountPaise: built.amountPaise,
      amount: built.totalAmount,
      currency: "INR",
      keyId: order.keyId,
      description,
      summaryName: built.summaryName,
      scheduledDate: built.scheduledDate,
      scheduledTime: built.scheduledTime,
      customer: {
        name: built.customerName,
        contact: built.customerPhone,
        email: built.customerEmail,
      },
    });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    const code = String((err as { code?: string })?.code || "INIT_ONLINE_FAILED");
    log.error("checkout_intent_failed", {
      errorCode: code,
      meta: { status, reason: publicErrorMessage(err, "Could not start online payment.") },
    });
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not start online payment."), code },
      { status },
    );
  }
}
