import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { hasAdminRole, requireApiCaller } from "@/lib/server/auth";
import { createRouteLogger } from "@/lib/server/logger";
import { assertRazorpayApiConfigured, processRazorpayRefund } from "@/lib/payments/razorpay";
import { notifyUser } from "@/lib/notifications/admin-notify";

export const runtime = "nodejs";
export const maxDuration = 60;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

type BulkRefundItemResult = {
  bookingId: string;
  bookingCode: string;
  ok: boolean;
  refundId?: string;
  refundedAmountPaise?: number;
  error?: string;
};

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const count = Math.min(Math.max(1, limit), items.length);
  await Promise.all(
    Array.from({ length: count }, async () => {
      while (true) {
        const idx = cursor;
        cursor += 1;
        if (idx >= items.length) break;
        results[idx] = await worker(items[idx]!);
      }
    }),
  );
  return results;
}

/**
 * Bulk Razorpay Refund processor for pending cancelled bookings.
 * - Protected by superAdmin / bookingManager RBAC.
 * - Atomically transitions each booking PENDING -> PROCESSING in a Firestore transaction
 *   so rapid double-clicks or concurrent single refunds can never double-refund.
 * - Processes with controlled concurrency (4) and never aborts the batch on a single failure.
 */
export async function POST(req: NextRequest) {
  const log = createRouteLogger("/api/admin/bookings/refund-bulk", req.headers.get("x-request-id"));
  try {
    const caller = await requireApiCaller(req);
    if (!hasAdminRole(caller, ["superAdmin", "bookingManager"])) {
      throw Object.assign(new Error("Admin access required"), { status: 403 });
    }
    assertRazorpayApiConfigured();

    const body = (await req.json().catch(() => ({}))) as {
      refundAllPending?: boolean;
      bookingIds?: string[];
      reason?: string;
    };

    const db = getAdminDb();
    const explicitIds = Array.isArray(body.bookingIds)
      ? [...new Set(body.bookingIds.map((id) => String(id || "").trim()).filter(Boolean))].slice(0, 100)
      : [];
    const refundAllPending = body.refundAllPending === true || explicitIds.length === 0;
    const reasonText = String(body.reason || "Admin bulk cancellation refund").trim().slice(0, 200);

    let candidateIds: string[] = [];
    if (explicitIds.length > 0) {
      candidateIds = explicitIds;
    } else if (refundAllPending) {
      const snap = await db
        .collection("bookings")
        .where("refundStatus", "==", "PENDING")
        .limit(100)
        .get();
      candidateIds = snap.docs
        .filter((d) => {
          const data = (d.data() || {}) as Record<string, unknown>;
          const st = String(data.status || "").toLowerCase();
          return st === "cancelled" || st === "canceled";
        })
        .map((d) => d.id);
    }

    if (candidateIds.length === 0) {
      return jsonWithCors(req, {
        ok: true,
        total: 0,
        succeeded: 0,
        failed: 0,
        totalRefundedPaise: 0,
        results: [],
      });
    }

    const allowRetryFailed = explicitIds.length > 0;

    const results = await runWithConcurrency<string, BulkRefundItemResult>(
      candidateIds,
      4,
      async (bookingId) => {
        const bookingRef = db.doc(`bookings/${bookingId}`);
        let paymentId = "";
        let refundPaise = 0;
        let bookingCode = bookingId.slice(-8).toUpperCase();
        let customerId = "";

        try {
          await db.runTransaction(async (tx) => {
            const snap = await tx.get(bookingRef);
            if (!snap.exists) {
              throw Object.assign(new Error("Booking not found"), { status: 404 });
            }
            const data = (snap.data() || {}) as Record<string, unknown>;
            const st = String(data.status || "").toLowerCase();
            if (st !== "cancelled" && st !== "canceled") {
              throw Object.assign(new Error("Booking is not cancelled"), { status: 409 });
            }
            const curRefundStatus = String(data.refundStatus || "").toUpperCase();
            const eligibleStatus =
              curRefundStatus === "PENDING" || (allowRetryFailed && curRefundStatus === "FAILED");
            if (!eligibleStatus) {
              throw Object.assign(
                new Error(`Skipped: refund status is ${curRefundStatus || "NONE"}`),
                { status: 409 },
              );
            }

            const payment = (data.payment as Record<string, unknown> | undefined) || {};
            paymentId = String(payment.razorpayPaymentId || data.razorpayPaymentId || "").trim();
            if (!paymentId) {
              throw Object.assign(new Error("Missing Razorpay payment ID"), { status: 400 });
            }

            const paidRupees = Number(payment.amount ?? data.paidAmount ?? data.totalAmount ?? 0);
            const alreadyRefundedRupees = Number(data.refundedTotalAmount ?? 0);
            const maxRefundablePaise = Math.max(
              0,
              Math.round((paidRupees - alreadyRefundedRupees) * 100),
            );
            const storedRefundablePaise = Math.round(Number(data.refundableAmountPaise) || 0);
            const cancelObj = (data.cancellation as Record<string, unknown> | undefined) || {};
            const cancelRefundPaise = Math.round(Number(cancelObj.refundAmount || 0) * 100);

            const targetPaise =
              storedRefundablePaise > 0
                ? storedRefundablePaise
                : cancelRefundPaise > 0
                  ? cancelRefundPaise
                  : maxRefundablePaise;

            if (targetPaise <= 0 || maxRefundablePaise <= 0) {
              throw Object.assign(new Error("No refundable balance remaining"), { status: 400 });
            }
            refundPaise = Math.min(targetPaise, maxRefundablePaise);
            bookingCode = String(data.bookingCode || bookingCode);
            customerId = String(data.customerId || "").trim();

            tx.update(bookingRef, {
              refundStatus: "PROCESSING",
              refundLockedAt: FieldValue.serverTimestamp(),
              refundLockedBy: caller.uid,
              updatedAt: FieldValue.serverTimestamp(),
            });
          });
        } catch (lockErr) {
          return {
            bookingId,
            bookingCode,
            ok: false,
            error: publicErrorMessage(lockErr, "Not eligible for refund"),
          };
        }

        const refundRupees = Math.round(refundPaise) / 100;
        let refundResult: { refundId: string; status?: string };
        try {
          refundResult = await processRazorpayRefund({
            paymentId,
            amountPaise: refundPaise,
            notes: {
              bookingId,
              refundedBy: caller.uid,
              mode: "bulk",
              reason: reasonText,
            },
          });
        } catch (gwErr) {
          const msg = publicErrorMessage(gwErr, "Gateway refund failed");
          await bookingRef
            .update({
              refundStatus: "FAILED",
              refundError: msg,
              updatedAt: FieldValue.serverTimestamp(),
            })
            .catch(() => undefined);
          return { bookingId, bookingCode, ok: false, error: msg };
        }

        const processedIso = new Date().toISOString();
        await bookingRef.update({
          refundStatus: "PROCESSED",
          refundId: refundResult.refundId,
          refundedAmountPaise: refundPaise,
          refundedTotalAmount: FieldValue.increment(refundRupees),
          refundProcessedAt: FieldValue.serverTimestamp(),
          refundProcessedBy: caller.uid,
          refundError: FieldValue.delete(),
          "payment.status": "REFUNDED",
          refund: {
            refundId: refundResult.refundId,
            amount: refundRupees,
            amountPaise: refundPaise,
            currency: "INR",
            status: refundResult.status || "processed",
            processedAt: FieldValue.serverTimestamp(),
            processedBy: caller.uid,
            reason: reasonText,
          },
          refundTimeline: FieldValue.arrayUnion({
            key: "refund_processed",
            label: "Refund Processed",
            at: processedIso,
            amountPaise: refundPaise,
            refundId: refundResult.refundId,
            note: `₹${refundRupees.toLocaleString("en-IN")} refunded via Razorpay`,
          }),
          updatedAt: FieldValue.serverTimestamp(),
        });

        if (customerId) {
          void notifyUser({
            collection: "customers",
            uid: customerId,
            eventType: "refund_processed",
            type: "payment",
            bookingId,
            title: "Refund Processed",
            body: `Your refund of ₹${refundRupees.toLocaleString("en-IN")} for booking #${bookingCode} has been processed.`,
            link: `/dashboard/bookings/${encodeURIComponent(bookingId)}`,
            dedupeKey: `cust_refund_${bookingId}_${refundResult.refundId}`,
          }).catch(() => undefined);
        }

        return {
          bookingId,
          bookingCode,
          ok: true,
          refundId: refundResult.refundId,
          refundedAmountPaise: refundPaise,
        };
      },
    );

    const succeeded = results.filter((r) => r.ok).length;
    const failed = results.length - succeeded;
    const totalRefundedPaise = results.reduce(
      (sum, r) => sum + (r.ok ? r.refundedAmountPaise || 0 : 0),
      0,
    );

    log.info("bulk_refund_completed", {
      uid: caller.uid,
      meta: { total: results.length, succeeded, failed, totalRefundedPaise },
    });

    return jsonWithCors(req, {
      ok: true,
      total: results.length,
      succeeded,
      failed,
      totalRefundedPaise,
      results,
    });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    log.error("bulk_refund_failed", {
      errorCode: String((err as { code?: string })?.code || status),
      meta: { status, reason: publicErrorMessage(err, "Bulk refund failed") },
    });
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Bulk refund failed") },
      { status },
    );
  }
}
