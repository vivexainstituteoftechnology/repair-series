import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import {
  requireApiCaller,
  requirePartnerBookingAccess,
} from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import { bookingPayableAmount } from "@/lib/payments/bookingAmount";
import {
  createRazorpayOrder,
  createRazorpayPaymentLink,
  createRazorpayQrCode,
  assertRazorpayApiConfigured,
} from "@/lib/payments/razorpay";
import { createRouteLogger } from "@/lib/server/logger";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  const log = createRouteLogger("/api/payments/razorpay/partner-collect", req.headers.get("x-request-id"));
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      mode?: "upi" | "qr";
    };

    const bookingId = String(body.bookingId || "").trim();
    const mode = body.mode === "upi" ? "upi" : "qr";
    if (!bookingId) {
      return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });
    }

    const db = getAdminDb();
    await assertActivePartnerAccount(db, caller);

    const bookingRef = db.doc(`bookings/${bookingId}`);
    const snap = await bookingRef.get();
    if (!snap.exists) {
      return jsonWithCors(req, { error: "Booking not found" }, { status: 404 });
    }

    const booking = (snap.data() || {}) as Record<string, unknown>;
    requirePartnerBookingAccess(caller, booking);

    const st = String(booking.status || "").toLowerCase();
    if (st === "cancelled") {
      return jsonWithCors(req, { error: "Booking is cancelled." }, { status: 400 });
    }

    const existingPay = (booking.payment as Record<string, unknown> | undefined) || {};
    const curPayStatus = String(existingPay.status || booking.paymentStatus || "").toUpperCase();
    if (curPayStatus === "PAID" || curPayStatus === "CASH_COLLECTED") {
      return jsonWithCors(req, {
        ok: true,
        mode,
        bookingId,
        amount: bookingPayableAmount(booking),
        amountPaise: Math.round(bookingPayableAmount(booking) * 100),
        status: curPayStatus,
        merchantName: "Repair Series",
      });
    }

    const amount = bookingPayableAmount(booking);
    const amountPaise = Math.max(100, Math.round(amount * 100));
    if (amount <= 0) {
      return jsonWithCors(req, { error: "Booking payable amount must be positive." }, { status: 400 });
    }

    const genSnap = await db.doc("settings/general").get().catch(() => null);
    const genData = (genSnap?.data() || {}) as Record<string, unknown>;
    const merchantName = String(genData.companyName || "Repair Series").trim();

    try {
      assertRazorpayApiConfigured();
    } catch (cfgErr) {
      log.error("partner_collect_unconfigured", {
        uid: caller.uid,
        errorCode: "RAZORPAY_CONFIG",
        meta: { bookingId, reason: String((cfgErr as Error)?.message || cfgErr).slice(0, 160) },
      });
      return jsonWithCors(
        req,
        {
          error:
            "Razorpay live/test credentials are not configured on the server. Use Cash Collection or configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.",
          code: "RAZORPAY_CONFIG",
        },
        { status: 503 },
      );
    }

    const bookingCode = String(booking.bookingCode || bookingId.slice(0, 8));
    const description = `Repair Series #${bookingCode} (${String(booking.serviceName || "Service")})`;
    const notes = {
      bookingId,
      bookingCode,
      purpose: mode === "upi" ? "partner_upi_collect" : "partner_qr_collect",
    };

    const order = await createRazorpayOrder({
      amountPaise,
      receipt: `p_${bookingId}`,
      notes,
    });

    let qrId = "";
    let qrImageUrl = "";
    let qrPayload = "";
    let paymentLinkId = "";
    let paymentUrl = "";

    if (mode === "qr") {
      try {
        const qr = await createRazorpayQrCode({
          amountPaise,
          name: merchantName,
          description,
          notes,
        });
        qrId = qr.qrId;
        qrImageUrl = qr.imageUrl;
        qrPayload = qr.qrString;
      } catch {
        // Fallback to Razorpay Payment Link if QR API addon isn't enabled on this Razorpay merchant
        const link = await createRazorpayPaymentLink({
          amountPaise,
          description,
          referenceId: `qr_${bookingId}`,
          customer: {
            name: String(booking.customerName || "Customer"),
            contact: String(booking.customerPhone || ""),
          },
          notes,
        });
        paymentLinkId = link.paymentLinkId;
        paymentUrl = link.shortUrl;
        qrPayload = link.shortUrl;
      }
    } else {
      const link = await createRazorpayPaymentLink({
        amountPaise,
        description,
        referenceId: `upi_${bookingId}`,
        customer: {
          name: String(booking.customerName || "Customer"),
          contact: String(booking.customerPhone || ""),
        },
        notes,
      });
      paymentLinkId = link.paymentLinkId;
      paymentUrl = link.shortUrl;
    }

    await bookingRef.update({
      payment: {
        ...existingPay,
        status: "PENDING",
        amount,
        razorpayOrderId: order.orderId,
        ...(qrId ? { razorpayQrId: qrId } : {}),
        ...(paymentLinkId ? { razorpayLinkId: paymentLinkId } : {}),
      },
      updatedAt: FieldValue.serverTimestamp(),
    });

    log.info("partner_collect_created", {
      uid: caller.uid,
      meta: {
        bookingId,
        mode,
        orderId: order.orderId,
        amountPaise,
        hasQr: Boolean(qrId),
        hasLink: Boolean(paymentLinkId),
      },
    });

    return jsonWithCors(req, {
      ok: true,
      mode,
      bookingId,
      amount,
      amountPaise,
      orderId: order.orderId,
      keyId: order.keyId,
      paymentLinkId: paymentLinkId || undefined,
      paymentUrl: paymentUrl || undefined,
      qrId: qrId || undefined,
      qrImageUrl: qrImageUrl || undefined,
      qrPayload: qrPayload || paymentUrl || undefined,
      upiUri: paymentUrl || undefined,
      merchantName,
      status: "PENDING",
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    log.error("partner_collect_failed", {
      errorCode: String((err as { code?: string })?.code || status),
      meta: { status, reason: publicErrorMessage(err, "Could not create Razorpay payment request") },
    });
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not create Razorpay payment request") },
      { status },
    );
  }
}
