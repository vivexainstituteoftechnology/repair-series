import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { freezeBookingEconomics } from "@/lib/booking/freeze-economics";
import { invoiceDocId } from "@/lib/server/finance";
import { sendBookingNotification } from "@/lib/notifications/send";

/**
 * Idempotent post-payment completion pipeline:
 * 1. Ensures booking status is Completed & completedAt is set
 * 2. Freezes immutable booking economics (Main Service + Spare Parts + Commissions)
 * 3. Generates & stores Cloudinary PDF invoice if not yet generated (non-fatal if unconfigured)
 * 4. Increments partner completedBookings count idempotently
 * 5. Dispatches completion & payment notifications
 */
export async function finalizeCompletedBooking(
  db: Firestore,
  bookingId: string,
): Promise<{
  invoicePdfUrl?: string;
  invoiceNumber?: string;
}> {
  const id = String(bookingId || "").trim();
  if (!id) return {};

  const bookingRef = db.doc(`bookings/${id}`);
  const snap = await bookingRef.get();
  if (!snap.exists) return {};
  const booking = (snap.data() || {}) as Record<string, unknown>;

  if (String(booking.status || "").trim() !== "Completed") {
    await bookingRef.update({
      status: "Completed",
      lifecycleStatus: "COMPLETED",
      completedAt: booking.completedAt || FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  // 1. Freeze immutable economics
  await freezeBookingEconomics(db, id).catch((err) => {
    console.warn("[CompletePipeline] freezeBookingEconomics warning:", (err as Error)?.message);
  });

  const freshSnap = await bookingRef.get();
  const freshBooking = (freshSnap.data() || booking) as Record<string, unknown>;

  // 2. Idempotent completedBookings stat increment
  const techId = String(freshBooking.technicianId || "").trim();
  if (techId) {
    const statEventRef = db.doc(`paymentEvents/booking_stat:${id}`);
    await db
      .runTransaction(async (tx) => {
        const stSnap = await tx.get(statEventRef);
        if (stSnap.exists) return;
        tx.set(statEventRef, {
          type: "partner_completed_booking_count",
          partnerId: techId,
          bookingId: id,
          processedAt: FieldValue.serverTimestamp(),
        });
        tx.set(
          db.doc(`technicians/${techId}`),
          {
            completedBookings: FieldValue.increment(1),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      })
      .catch(() => undefined);
  }

  // 3. Idempotent invoice generation (non-fatal if storage/email credentials aren't set)
  let invoicePdfUrl = String(freshBooking.invoicePdfUrl || "").trim();
  let invoiceNumber = String(freshBooking.invoiceNumber || "").trim();
  try {
    const invId = String(freshBooking.invoiceId || invoiceDocId(id));
    const invSnap = await db.doc(`invoices/${invId}`).get();
    const existingInv = invSnap.exists ? (invSnap.data() as Record<string, unknown>) : null;
    if (!invoicePdfUrl && existingInv?.pdfUrl) {
      invoicePdfUrl = String(existingInv.pdfUrl);
    }
    if (!invoicePdfUrl) {
      const { generateAndStoreInvoice, invoiceSecretsFromEnv } = await import(
        "@/lib/invoice/server"
      );
      const res = await generateAndStoreInvoice(db, {
        bookingId: id,
        booking: freshBooking,
        existingInvoice: existingInv,
        force: false,
        sendEmail: true,
        secrets: invoiceSecretsFromEnv(),
      });
      invoicePdfUrl = String(res.pdfUrl || invoicePdfUrl || "");
      invoiceNumber = String(res.invoiceNumber || invoiceNumber || "");
    }
  } catch (err) {
    console.warn("[CompletePipeline] Invoice generation skipped/deferred:", (err as Error)?.message);
  }

  // 4. Customer & partner completion notifications
  await sendBookingNotification({
    eventType: "completed",
    bookingId: id,
    customerId: String(freshBooking.customerId || ""),
    technicianId: techId,
    serviceName: String(freshBooking.serviceName || ""),
    bookingCode: String(freshBooking.bookingCode || ""),
    audience: "both",
  }).catch(() => undefined);

  return {
    ...(invoicePdfUrl ? { invoicePdfUrl } : {}),
    ...(invoiceNumber ? { invoiceNumber } : {}),
  };
}
