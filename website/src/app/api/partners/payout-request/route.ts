import { FieldValue } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import { notifyAdmins, notifyUser } from "@/lib/notifications/admin-notify";

export const runtime = "nodejs";

const OPEN_STATUSES = new Set(["PENDING", "APPROVED"]);

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const partnerId = String(caller.uid || "").trim();
    if (!partnerId) {
      return jsonWithCors(req, { error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      amountRupees?: number;
      amount?: number;
      amountPaise?: number;
    };
    const rawRupees =
      body.amountRupees ??
      body.amount ??
      (Number(body.amountPaise) > 0 ? Number(body.amountPaise) / 100 : 0);
    const amountRupees = Math.round(Number(String(rawRupees).replace(/,/g, "")) * 100) / 100;
    if (!Number.isFinite(amountRupees) || amountRupees <= 0) {
      return jsonWithCors(req, { error: "Enter a valid amount greater than ₹0" }, { status: 400 });
    }

    const db = getAdminDb();
    await assertActivePartnerAccount(db, caller);
    const walletRef = db.doc(`partnerWallets/${partnerId}`);
    const payoutColRef = db.collection(`technicians/${partnerId}/payoutRequests`);
    const requestRef = payoutColRef.doc();
    const amountPaise = Math.round(amountRupees * 100);
    let availablePaiseAfter = 0;

    // Atomic check-and-create inside Firestore transaction prevents concurrent over-requesting
    await db.runTransaction(async (tx) => {
      const [walletSnap, allPending] = await Promise.all([
        tx.get(walletRef),
        tx.get(payoutColRef),
      ]);
      const balancePaise = Math.round(Number(walletSnap.data()?.balancePaise) || 0);
      if (balancePaise <= 0) {
        throw Object.assign(new Error("No positive settlement balance available"), { status: 400 });
      }

      let pendingPaise = 0;
      for (const d of allPending.docs) {
        const st = String(d.data()?.status || "pending").toUpperCase();
        if (!OPEN_STATUSES.has(st)) continue;
        pendingPaise += Math.round(
          Number(d.data()?.amountPaise ?? (Number(d.data()?.amount) || 0) * 100) || 0,
        );
      }

      const availablePaise = Math.max(0, balancePaise - pendingPaise);
      if (amountPaise > availablePaise) {
        throw Object.assign(
          new Error("Amount exceeds available balance after pending requests"),
          {
            status: 400,
            availableRupees: availablePaise / 100,
            pendingRupees: pendingPaise / 100,
          },
        );
      }

      availablePaiseAfter = availablePaise - amountPaise;
      tx.set(requestRef, {
        amount: amountRupees,
        amountPaise,
        status: "PENDING",
        partnerId,
        walletBalancePaise: balancePaise,
        availablePayoutPaise: availablePaiseAfter,
        createdAt: FieldValue.serverTimestamp(),
      });
    });

    await Promise.all([
      notifyUser({
        collection: "technicians",
        uid: partnerId,
        eventType: "payout_requested",
        type: "payment",
        title: "Payout Request Submitted",
        body: `Your payout request for ₹${amountRupees.toLocaleString("en-IN")} has been submitted for admin review.`,
        link: "/earnings",
        dedupeKey: `partner_payout_req_${requestRef.id}`,
      }).catch(() => undefined),
      notifyAdmins({
        eventType: "payout_requested",
        category: "payout",
        title: "New Partner Payout Request",
        body: `Partner requested ₹${amountRupees.toLocaleString("en-IN")} payout.`,
        technicianId: partnerId,
        payoutRequestId: requestRef.id,
        link: "/payouts",
        dedupeKey: `admin_payout_req_${requestRef.id}`,
      }).catch(() => undefined),
    ]);

    return jsonWithCors(req, {
      ok: true,
      requestId: requestRef.id,
      status: "PENDING",
      availableRupeesAfter: availablePaiseAfter / 100,
    });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    const extra: Record<string, unknown> = {};
    if ((err as { availableRupees?: number }).availableRupees != null) {
      extra.availableRupees = (err as { availableRupees: number }).availableRupees;
    }
    if ((err as { pendingRupees?: number }).pendingRupees != null) {
      extra.pendingRupees = (err as { pendingRupees: number }).pendingRupees;
    }
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Could not submit payout request"), ...extra },
      { status },
    );
  }
}
