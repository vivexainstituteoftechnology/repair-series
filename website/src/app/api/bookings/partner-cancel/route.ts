import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import {
  callerIsAssignedPartner,
  requireApiCaller,
  requirePartnerBookingAccess,
} from "@/lib/server/auth";
import { assertActivePartnerAccount } from "@/lib/server/partner-auth";
import {
  isPartnerCancellableBooking,
  PARTNER_CANCEL_REASONS,
} from "@/lib/booking/cancellationReasons";
import { ASSIGNMENT_STATUS, LIFECYCLE } from "@/lib/booking/lifecycle";
import { releaseBookingBusySlotsTransactional } from "@/lib/server/assignment/busySlots";
import { assignPartner } from "@/lib/server/assignment/assignPartner";
import { notifyAdmins, notifyUser } from "@/lib/notifications/admin-notify";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

const VALID_REASONS = new Set<string>(PARTNER_CANCEL_REASONS);

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      reason?: string;
      details?: string;
    };

    const bookingId = String(body.bookingId || "").trim();
    const rawReason = String(body.reason || "").trim();
    const details = String(body.details || "").trim().slice(0, 500);

    if (!bookingId) {
      return jsonWithCors(req, { error: "Booking ID is required." }, { status: 400 });
    }
    if (!rawReason || !VALID_REASONS.has(rawReason)) {
      return jsonWithCors(
        req,
        { error: "Please select a valid cancellation reason." },
        { status: 400 },
      );
    }
    if (rawReason === "Other" && details.length < 5) {
      return jsonWithCors(
        req,
        { error: "Please provide a short explanation for selecting 'Other'." },
        { status: 400 },
      );
    }

    const db = getAdminDb();
    await assertActivePartnerAccount(db, caller);

    const bookingRef = db.doc(`bookings/${bookingId}`);
    const cancelReasonDisplay = rawReason === "Other" ? `Other: ${details}` : rawReason;

    let customerId = "";
    let partnerId = "";
    let partnerName = "";
    let serviceName = "";
    let bookingCode = "";
    let shouldReassign = false;
    let prevDateStr = "";
    let prevReserved: number[] = [];
    let excludeIds: string[] = [];

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(bookingRef);
      if (!snap.exists) {
        throw Object.assign(new Error("Booking not found."), { status: 404 });
      }
      const booking = (snap.data() || {}) as Record<string, unknown>;
      requirePartnerBookingAccess(caller, booking);

      // Guard against duplicate cancellation by the same partner
      const alreadyCancelledBy = Array.isArray(booking.cancelledPartnerIds)
        ? (booking.cancelledPartnerIds as string[])
        : [];
      const actorId = callerIsAssignedPartner(caller, booking)
        ? caller.uid
        : String(booking.technicianId || caller.uid).trim();
      if (alreadyCancelledBy.includes(actorId)) {
        throw Object.assign(new Error("You have already cancelled this booking."), {
          status: 409,
          code: "DUPLICATE_CANCELLATION",
        });
      }

      const eligibility = isPartnerCancellableBooking(booking);
      if (!eligibility.ok) {
        throw Object.assign(new Error(eligibility.reason || "Booking cannot be cancelled."), {
          status: 400,
          code: eligibility.code,
        });
      }

      customerId = String(booking.customerId || "").trim();
      partnerId = actorId;
      partnerName = String(booking.technicianName || "").trim();
      serviceName = String(booking.serviceName || "Service").trim();
      bookingCode = String(booking.bookingCode || bookingId.slice(0, 8).toUpperCase()).trim();

      prevDateStr = String(
        booking.scheduledSlotDate || booking.scheduleDateKey || booking.date || "",
      ).trim();
      prevReserved = Array.isArray(booking.reservedSlotIndices)
        ? (booking.reservedSlotIndices as unknown[])
            .map(Number)
            .filter((n) => Number.isFinite(n) && n >= 1)
        : booking.scheduledSlotIndex != null && Number.isFinite(Number(booking.scheduledSlotIndex))
          ? [Number(booking.scheduledSlotIndex)]
          : [];

      const existingExcluded = Array.isArray(booking.excludedTechnicianIds)
        ? (booking.excludedTechnicianIds as string[])
        : [];
      excludeIds = [...new Set([...existingExcluded, partnerId].filter(Boolean))];

      const statusLower = String(booking.status || "").toLowerCase();
      const lifecycleUpper = String(booking.lifecycleStatus || "").toUpperCase();
      const jobAlreadyStarted =
        statusLower === "inprogress" ||
        statusLower === "started" ||
        statusLower === "paused" ||
        lifecycleUpper === "JOB_STARTED" ||
        lifecycleUpper === "DIAGNOSIS" ||
        lifecycleUpper === "ADDITIONAL_APPROVAL" ||
        lifecycleUpper === "WORK_IN_PROGRESS" ||
        lifecycleUpper === "JOB_PAUSE_REQUESTED" ||
        lifecycleUpper === "JOB_PAUSED" ||
        lifecycleUpper === "WORK_COMPLETED" ||
        lifecycleUpper === "PAYMENT_PENDING";

      // Eligible for automatic reassignment only before job has actually started
      shouldReassign = !jobAlreadyStarted;

      const nowIso = new Date().toISOString();
      const historyEntry = {
        bookingId,
        partnerId,
        partnerName: partnerName || null,
        cancelledBy: "partner",
        cancelledByRole: "partner",
        cancelledByUid: caller.uid,
        reason: rawReason,
        ...(details ? { details } : {}),
        reasonDisplay: cancelReasonDisplay,
        previousStatus: booking.status || "Assigned",
        previousLifecycleStatus: booking.lifecycleStatus || null,
        reassignedFlow: shouldReassign,
        cancelledAt: nowIso,
      };

      const prevHistory = Array.isArray(booking.cancellationHistory)
        ? [...(booking.cancellationHistory as unknown[])]
        : [];
      prevHistory.push(historyEntry);

      // Update partnerAssignments row if present (preserve sibling partners on multi-partner bookings)
      const prevAssignments = Array.isArray(booking.partnerAssignments)
        ? (booking.partnerAssignments as Array<Record<string, unknown>>).map((row) =>
            String(row.partnerId || "").trim() === partnerId
              ? { ...row, status: "CANCELLED_BY_PARTNER", cancelledAt: nowIso, cancelReason: cancelReasonDisplay }
              : row,
          )
        : [];
      const remainingActivePartners = prevAssignments.filter(
        (row) =>
          String(row.partnerId || "").trim() &&
          String(row.partnerId || "").trim() !== partnerId &&
          String(row.status || "").toUpperCase() !== "CANCELLED_BY_PARTNER" &&
          String(row.status || "").toUpperCase() !== "DECLINED",
      );
      const hasRemainingMultiPartner = remainingActivePartners.length > 0;
      if (hasRemainingMultiPartner) {
        shouldReassign = false;
      }

      const updatePayload: Record<string, unknown> = {
        cancelledPartnerIds: FieldValue.arrayUnion(partnerId),
        excludedTechnicianIds: excludeIds,
        cancellationHistory: prevHistory,
        lastPartnerCancellation: historyEntry,
        cancellationReason: cancelReasonDisplay,
        cancelledBy: "partner",
        cancelledByRole: "partner",
        cancelledByUid: caller.uid,
        cancelledPartnerId: partnerId,
        cancelledAt: FieldValue.serverTimestamp(),
        partnerAssignments: prevAssignments.length ? prevAssignments : FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      if (hasRemainingMultiPartner) {
        const nextPrimaryId = String(remainingActivePartners[0]?.partnerId || "").trim();
        updatePayload.technicianId = nextPrimaryId;
        if (remainingActivePartners[0]?.partnerName) {
          updatePayload.technicianName = String(remainingActivePartners[0].partnerName);
        }
      } else if (shouldReassign) {
        updatePayload.status = "New";
        updatePayload.technicianId = null;
        updatePayload.technicianName = "";
        updatePayload.lifecycleStatus = LIFECYCLE.FINDING_PARTNER;
        updatePayload.assignmentStatus = ASSIGNMENT_STATUS.SEARCHING;
        updatePayload.findingPartnerSince = FieldValue.serverTimestamp();
      } else {
        updatePayload.status = "Cancelled";
        updatePayload.lifecycleStatus = LIFECYCLE.CANCELLED;
        updatePayload.assignmentStatus = ASSIGNMENT_STATUS.DECLINED;
      }

      tx.update(bookingRef, updatePayload);

      // Dedicated audit & tracking record for Admin Panel and partner booking history
      const cancelDocRef = db.collection("bookingCancellations").doc();
      tx.set(cancelDocRef, {
        ...historyEntry,
        bookingCode,
        serviceName,
        customerId,
        finalBookingStatus: shouldReassign ? "Reassigning" : "Cancelled",
        createdAt: FieldValue.serverTimestamp(),
      });
    });

    // Release cancelled partner's busy slots so they are no longer locked on that window
    if (partnerId) {
      await releaseBookingBusySlotsTransactional(db, {
        technicianId: partnerId,
        bookingId,
        dateStr: prevDateStr,
        slotIndices: prevReserved,
      }).catch(() => undefined);
    }

    let reassignedTo: string | null = null;
    if (shouldReassign) {
      try {
        const result = await assignPartner({
          bookingId,
          mode: "nearest",
          caller: { uid: "internal", role: "internal" },
          excludeTechnicianIds: excludeIds,
        });
        reassignedTo = result.technicianId || null;
      } catch {
        // Leave booking in FINDING_PARTNER queue for dispatch / admin manual assignment
        reassignedTo = null;
      }
    }

    // Immediate customer notification
    if (customerId) {
      await notifyUser({
        collection: "customers",
        uid: customerId,
        eventType: "partner_cancelled_booking",
        type: "booking",
        title: shouldReassign
          ? `Partner Update for ${serviceName}`
          : `Booking Cancelled (${bookingCode})`,
        body: shouldReassign
          ? `Your assigned partner could not attend due to an unavoidable reason. We are ${reassignedTo ? "assigning a new partner immediately" : "finding another verified partner for your booking"}.`
          : `Your partner cancelled booking ${bookingCode} (${serviceName}). Reason: ${cancelReasonDisplay}. Our support team has been notified.`,
        bookingId,
        link: `/dashboard/bookings/${bookingId}`,
        dedupeKey: `partner_cancel_cust_${bookingId}_${partnerId}`,
      }).catch(() => undefined);
    }

    // Immediate Admin notification
    await notifyAdmins({
      eventType: "partner_cancelled_booking",
      category: "booking",
      title: `Partner Cancelled Booking (${bookingCode})`,
      body: `Partner ${partnerName || partnerId} cancelled ${serviceName}. Reason: ${cancelReasonDisplay}. Status: ${reassignedTo ? "Auto-reassigned to another partner" : shouldReassign ? "Finding new partner" : "Cancelled (needs review)"}.`,
      bookingId,
      customerId,
      technicianId: partnerId,
      link: "/bookings",
      dedupeKey: `partner_cancel_admin_${bookingId}_${partnerId}`,
    }).catch(() => undefined);

    return jsonWithCors(req, {
      ok: true,
      bookingId,
      cancelledBy: "partner",
      reason: cancelReasonDisplay,
      reassigned: Boolean(reassignedTo),
      findingPartner: shouldReassign && !reassignedTo,
      newStatus: shouldReassign ? "New" : "Cancelled",
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      {
        error: publicErrorMessage(err, "Could not cancel booking."),
        code: (err as { code?: string })?.code,
      },
      { status },
    );
  }
}
