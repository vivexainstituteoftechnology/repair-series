import { NextRequest } from "next/server";
import { jsonWithCors } from "@/lib/api/cors";
import { adminCredentialFailure, requireApiCaller } from "@/lib/server/auth";
import { publicErrorMessage } from "@/lib/server/http";
import { assignPartner, type AssignMode } from "@/lib/server/assignment/assignPartner";
import {
  classifyFirebaseAdminErrorCode,
  clientMessageForAdminFailure,
  logSafeFirebaseAdminFailure,
} from "@/lib/firebase/adminErrors";
import { logAssignmentFailure } from "@/lib/server/assignment/assignmentLog";
import { notifyAdmins } from "@/lib/notifications/admin-notify";

export async function handleAssignPost(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      mode?: AssignMode;
      technicianId?: string;
      dateStr?: string;
      slotIndex?: number;
      slotLabel?: string;
      reservedSlotIndices?: number[];
      startMin?: number;
      endMin?: number;
      durationMinutes?: number;
      categoryId?: string;
      serviceTypeId?: string;
      serviceCategoryId?: string;
      userLat?: number;
      userLng?: number;
      excludeTechnicianIds?: string[];
    };
    const result = await assignPartner({
      bookingId: String(body.bookingId || ""),
      mode: body.mode || (body.technicianId ? "specific" : "nearest"),
      caller,
      technicianId: body.technicianId,
      dateStr: body.dateStr,
      slotIndex: body.slotIndex,
      slotLabel: body.slotLabel,
      reservedSlotIndices: body.reservedSlotIndices,
      startMin: body.startMin,
      endMin: body.endMin,
      durationMinutes: body.durationMinutes,
      categoryId: body.categoryId,
      serviceTypeId: body.serviceTypeId,
      serviceCategoryId: body.serviceCategoryId,
      userLat: body.userLat,
      userLng: body.userLng,
      excludeTechnicianIds: body.excludeTechnicianIds,
    });
    if (result?.success && result?.technicianId && body.bookingId) {
      await notifyAdmins({
        eventType: "assigned",
        category: "booking",
        title: `New Booking Assigned (${String(body.bookingId).slice(0, 8)})`,
        body: `Partner assigned for ${body.dateStr || "scheduled"} ${body.slotLabel || "slot"}.`,
        bookingId: String(body.bookingId),
        technicianId: String(result.technicianId),
        link: "/bookings",
        dedupeKey: `admin_assigned_${body.bookingId}_${result.technicianId}`,
      }).catch(() => undefined);
    }
    return jsonWithCors(req, result);
  } catch (err) {
    const serverCreds = adminCredentialFailure(err);
    const errMsg = String((err as Error)?.message || "");
    const firestoreInvalid =
      /invalid argument|INVALID_ARGUMENT|server timestamp.*array|Cannot use "serverTimestamp"/i.test(
        errMsg,
      );
    const status = serverCreds
      ? 503
      : firestoreInvalid
        ? 400
        : Number((err as { status?: number })?.status) || 500;
    if (serverCreds) {
      logSafeFirebaseAdminFailure(err, "api/bookings/assign");
    } else {
      logAssignmentFailure({
        stage: "api-assign",
        status,
        code: (err as { code?: string }).code,
        message: String((err as Error)?.message || "").slice(0, 200),
      });
    }
    const code = serverCreds
      ? classifyFirebaseAdminErrorCode(err)
      : firestoreInvalid
        ? "FIRESTORE_INVALID_DATA"
        : String((err as { code?: string }).code || "").trim() || undefined;
    const error = serverCreds
      ? clientMessageForAdminFailure(err)
      : publicErrorMessage(err, "Could not assign a partner");
    return jsonWithCors(
      req,
      {
        success: false,
        error,
        code,
      },
      { status },
    );
  }
}
