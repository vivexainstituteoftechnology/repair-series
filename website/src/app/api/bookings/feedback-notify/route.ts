import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireApiCaller } from "@/lib/server/auth";
import { apiOptions, jsonWithCors } from "@/lib/server/http";
import {
  collectTokensFromDoc,
  deliverToTokens,
  pruneInvalidTokens,
} from "@/lib/notifications/push";

export const runtime = "nodejs";
export const maxDuration = 20;

const DEFAULT_FORM_URL = "https://forms.gle/VJU5mk8V69bfe4yv7";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Sends a single post-booking feedback push notification to the booking's customer.
 * Strictly idempotent per booking via `feedbackPushSentAt` inside a Firestore transaction.
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    if (caller.role !== "customer" && caller.role !== "admin") {
      return jsonWithCors(req, { ok: false, error: "Forbidden" }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as { bookingId?: string };
    const bookingId = String(body.bookingId || "").trim();
    if (!bookingId) {
      return jsonWithCors(req, { ok: false, error: "Missing bookingId" }, { status: 400 });
    }

    const db = getAdminDb();
    const appSnap = await db.doc("settings/app").get();
    const cfg = (appSnap.exists ? appSnap.data()?.postBookingFeedback : null) as
      | { enabled?: unknown; formUrl?: unknown }
      | null;

    if (cfg && cfg.enabled === false) {
      return jsonWithCors(req, { ok: true, skipped: "disabled" }, { status: 200 });
    }

    const formUrl = String(cfg?.formUrl || DEFAULT_FORM_URL).trim() || DEFAULT_FORM_URL;
    const bookingRef = db.doc(`bookings/${bookingId}`);

    const txResult = await db.runTransaction(async (tx) => {
      const snap = await tx.get(bookingRef);
      if (!snap.exists) {
        return { kind: "not_found" as const };
      }
      const booking = (snap.data() || {}) as Record<string, unknown>;
      const ownerId = String(booking.customerId || booking.userId || "").trim();
      if (caller.role !== "admin" && ownerId !== caller.uid) {
        return { kind: "forbidden" as const };
      }
      if (booking.feedbackPushSentAt) {
        return { kind: "already_sent" as const, ownerId };
      }
      tx.update(bookingRef, {
        feedbackPushSentAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { kind: "send" as const, ownerId };
    });

    if (txResult.kind === "not_found") {
      return jsonWithCors(req, { ok: false, error: "Booking not found" }, { status: 404 });
    }
    if (txResult.kind === "forbidden") {
      return jsonWithCors(req, { ok: false, error: "Forbidden" }, { status: 403 });
    }
    if (txResult.kind === "already_sent") {
      return jsonWithCors(req, { ok: true, skipped: "already_sent" }, { status: 200 });
    }

    const customerSnap = await db.doc(`customers/${txResult.ownerId}`).get();
    if (!customerSnap.exists) {
      return jsonWithCors(req, { ok: true, sent: 0 }, { status: 200 });
    }

    const tokens = collectTokensFromDoc((customerSnap.data() || {}) as Record<string, unknown>);
    if (!tokens.length) {
      return jsonWithCors(req, { ok: true, sent: 0 }, { status: 200 });
    }

    const delivery = await deliverToTokens(tokens, {
      title: "Please share your feedback",
      body: "We hope you had a smooth booking experience with Repair Series. Tap to share quick feedback.",
      data: {
        type: "post_booking_feedback",
        bookingId,
        url: formUrl,
        link: formUrl,
      },
    });

    if (delivery.invalid.length > 0) {
      await pruneInvalidTokens(db, "customers", txResult.ownerId, delivery.invalid).catch(
        () => undefined,
      );
    }

    return jsonWithCors(req, { ok: true, sent: delivery.total }, { status: 200 });
  } catch (err) {
    const status = Number((err as { status?: number })?.status || 500);
    return jsonWithCors(
      req,
      { ok: false, error: err instanceof Error ? err.message : "Failed to send notification" },
      { status },
    );
  }
}
