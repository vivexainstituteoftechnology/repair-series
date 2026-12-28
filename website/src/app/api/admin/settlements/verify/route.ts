import { FieldValue } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { assertAdminPanelCaller } from "@/lib/server/adminAccess";
import { notifyUser } from "@/lib/notifications/admin-notify";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/** Verify partner remittance and post settlement-clearing wallet credit. */
export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    await assertAdminPanelCaller(caller, ["superAdmin"]);

    const body = (await req.json().catch(() => ({}))) as {
      submissionId?: string;
      approve?: boolean;
      rejectionReason?: string;
    };
    const submissionId = String(body.submissionId || "").trim();
    if (!submissionId) {
      return jsonWithCors(req, { error: "Missing submissionId" }, { status: 400 });
    }

    const db = getAdminDb();
    const subRef = db.doc(`settlementSubmissions/${submissionId}`);

    if (body.approve === false) {
      let partnerToNotify = "";
      let alreadyFinal = false;
      await db.runTransaction(async (tx) => {
        const subSnap = await tx.get(subRef);
        if (!subSnap.exists) {
          throw Object.assign(new Error("Submission not found"), { status: 404 });
        }
        const sub = subSnap.data() || {};
        const st = String(sub.status || "").toUpperCase();
        if (st === "VERIFIED") {
          throw Object.assign(new Error("Cannot reject an already verified submission"), { status: 409 });
        }
        if (st === "REJECTED") {
          alreadyFinal = true;
          return;
        }
        partnerToNotify = String(sub.partnerId || "");
        tx.update(subRef, {
          status: "REJECTED",
          rejectionReason: String(body.rejectionReason || "").trim(),
          verifiedAt: FieldValue.serverTimestamp(),
          verifiedBy: caller.uid,
        });
      });
      if (!alreadyFinal && partnerToNotify) {
        await notifyUser({
          collection: "technicians",
          uid: partnerToNotify,
          eventType: "settlement_rejected",
          type: "payment",
          title: "Cash Settlement Rejected",
          body: String(body.rejectionReason || "").trim() || "Your cash settlement submission was rejected by admin.",
          link: "/earnings",
          dedupeKey: `partner_settlement_rej_${submissionId}`,
        }).catch(() => undefined);
      }
      return jsonWithCors(req, { ok: true, rejected: true, alreadyFinal });
    }

    const idempotencyKey = `settlement_clear:${submissionId}`;
    let partnerId = "";
    let amountPaise = 0;
    let alreadyVerified = false;

    await db.runTransaction(async (tx) => {
      const eventRef = db.doc(`paymentEvents/${idempotencyKey}`);
      const [subSnap, eventSnap] = await Promise.all([tx.get(subRef), tx.get(eventRef)]);
      if (!subSnap.exists) {
        throw Object.assign(new Error("Submission not found"), { status: 404 });
      }
      const sub = subSnap.data() || {};
      const st = String(sub.status || "").toUpperCase();
      if (eventSnap.exists || st === "VERIFIED") {
        alreadyVerified = true;
        return;
      }
      if (st === "REJECTED") {
        throw Object.assign(new Error("Submission was already rejected"), { status: 409 });
      }

      partnerId = String(sub.partnerId || "").trim();
      amountPaise = Math.round(Number(sub.amountPaise) || 0);
      const settlementId = String(sub.settlementId || "").trim();

      const settlementRef = db.doc(`cashSettlements/${settlementId}`);
      const walletRef = db.doc(`partnerWallets/${partnerId}`);
      const [settlementSnap, walletSnap] = await Promise.all([
        tx.get(settlementRef),
        tx.get(walletRef),
      ]);
      const settlement = settlementSnap.data() || {};
      const openingBalancePaise = Math.round(Number(walletSnap.data()?.balancePaise) || 0);
      const closingBalancePaise = openingBalancePaise + amountPaise;

      const remitted =
        Math.round(Number(settlement.amountRemittedPaise) || 0) + amountPaise;
      const companyDue = Math.round(Number(settlement.companyShareDuePaise) || 0);
      const outstanding = Math.max(0, companyDue - remitted);

      tx.set(db.doc(`walletLedger/${idempotencyKey}`), {
        transactionId: idempotencyKey,
        partnerId,
        bookingId: null,
        type: "SETTLEMENT_CLEARING",
        direction: "CREDIT",
        amountPaise,
        openingBalancePaise,
        closingBalancePaise,
        balanceImpact: amountPaise,
        currency: "INR",
        status: "POSTED",
        sourceType: "SETTLEMENT_VERIFIED",
        sourceId: submissionId,
        idempotencyKey,
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.set(
        walletRef,
        {
          partnerId,
          currency: "INR",
          balancePaise: closingBalancePaise,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );

      tx.set(
        settlementRef,
        {
          amountRemittedPaise: remitted,
          amountOutstandingPaise: outstanding,
          status: outstanding > 0 ? "PARTIAL" : "SETTLED",
          verifiedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );

      tx.update(subRef, {
        status: "VERIFIED",
        verifiedAt: FieldValue.serverTimestamp(),
        verifiedBy: caller.uid,
      });

      tx.set(eventRef, {
        type: "settlement_clearing",
        submissionId,
        partnerId,
        amountPaise,
        processedAt: FieldValue.serverTimestamp(),
      });
    });

    if (!alreadyVerified && partnerId) {
      await notifyUser({
        collection: "technicians",
        uid: partnerId,
        eventType: "settlement_verified",
        type: "payment",
        title: "Cash Settlement Verified",
        body: `Your ₹${(amountPaise / 100).toLocaleString("en-IN")} cash settlement has been verified and credited.`,
        link: "/earnings",
        dedupeKey: `partner_settlement_ok_${submissionId}`,
      }).catch(() => undefined);
    }

    return jsonWithCors(req, { ok: true, verified: true, alreadyVerified });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(req, { error: publicErrorMessage(err, "Verify failed") }, { status });
  }
}
