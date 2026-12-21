import { FieldValue, type Transaction } from "firebase-admin/firestore";
import { getChatAdminDb } from "./firebase-admin";

/**
 * Per-user sliding window limiter persisted safely in Firestore (stateless across Vercel lambdas).
 * Allows up to maxRequests per windowMs.
 */
export async function checkChatRateLimit(
  uid: string,
  bucket: string,
  maxRequests = 40,
  windowMs = 60_000,
): Promise<void> {
  const db = getChatAdminDb();
  const windowId = Math.floor(Date.now() / windowMs);
  const ref = db.doc(`rateLimits/${bucket}_${uid}_${windowId}`);

  await db.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(ref);
    const current = snap.exists ? Number(snap.data()?.count || 0) : 0;
    if (current >= maxRequests) {
      throw Object.assign(
        new Error("You are sending messages too quickly. Please wait a moment."),
        { status: 429, code: "RATE_LIMITED" },
      );
    }
    tx.set(
      ref,
      {
        count: current + 1,
        uid,
        bucket,
        expiresAt: Date.now() + windowMs * 2,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  });
}
