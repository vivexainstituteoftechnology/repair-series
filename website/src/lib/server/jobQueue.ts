import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { logEvent } from "@/lib/server/logger";

export type BackgroundJobType =
  | "generate_invoice_pdf"
  | "send_email"
  | "send_push_fanout"
  | "partner_assignment_retry"
  | "csv_bulk_import";

export interface BackgroundJobPayload {
  type: BackgroundJobType;
  dedupeKey?: string;
  payload: Record<string, unknown>;
  maxAttempts?: number;
}

const COLLECTION = "backgroundJobs";

/**
 * Enqueues heavy/slow work (PDF invoices, emails, push fan-outs, retries)
 * into a durable Firestore queue so user-facing HTTP responses return fast.
 * Supports idempotent deduplication and dead-letter handling (`status: "dead_letter"`).
 */
export async function enqueueBackgroundJob(
  db: Firestore,
  job: BackgroundJobPayload,
): Promise<string> {
  const maxAttempts = job.maxAttempts ?? 4;
  const docRef = job.dedupeKey
    ? db.collection(COLLECTION).doc(`${job.type}_${job.dedupeKey}`.replace(/[^a-zA-Z0-9_-]/g, "_"))
    : db.collection(COLLECTION).doc();

  await docRef.set(
    {
      type: job.type,
      payload: job.payload,
      status: "pending",
      attempts: 0,
      maxAttempts,
      lastError: null,
      createdAt: FieldValue.serverTimestamp(),
      nextAttemptAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  logEvent({
    level: "info",
    route: "backgroundJobs",
    message: `Enqueued ${job.type}`,
    meta: { jobId: docRef.id, dedupeKey: job.dedupeKey || null },
  });

  return docRef.id;
}

export async function markBackgroundJobResult(
  db: Firestore,
  jobId: string,
  outcome: { ok: true } | { ok: false; error: string; currentAttempts: number; maxAttempts: number },
): Promise<void> {
  const ref = db.collection(COLLECTION).doc(jobId);
  if (outcome.ok) {
    await ref.set(
      {
        status: "completed",
        completedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    return;
  }

  const nextAttempts = outcome.currentAttempts + 1;
  const exhausted = nextAttempts >= outcome.maxAttempts;
  await ref.set(
    {
      status: exhausted ? "dead_letter" : "pending",
      attempts: nextAttempts,
      lastError: String(outcome.error || "Unknown error").slice(0, 500),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  logEvent({
    level: exhausted ? "error" : "warn",
    route: "backgroundJobs",
    errorCode: exhausted ? "JOB_DEAD_LETTER" : "JOB_RETRY_SCHEDULED",
    message: exhausted ? "Background job moved to dead_letter" : "Background job scheduled for retry",
    meta: { jobId, attempts: nextAttempts, maxAttempts: outcome.maxAttempts },
  });
}
