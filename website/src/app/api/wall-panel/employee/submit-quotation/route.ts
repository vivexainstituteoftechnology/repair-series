import { FieldValue } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import { assertAssignedWallPanelEmployee } from "@/lib/wall-panel/access";
import { assertWallPanelTransition } from "@/lib/wall-panel/status";
import type { WallPanelQuotationLine } from "@/lib/wall-panel/types";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const body = (await req.json().catch(() => ({}))) as {
      bookingId?: string;
      lines?: WallPanelQuotationLine[];
      totalRupees?: number;
      notes?: string;
    };
    const bookingId = String(body.bookingId || "").trim();
    if (!bookingId) return jsonWithCors(req, { error: "Missing bookingId" }, { status: 400 });

    const lines = Array.isArray(body.lines) ? body.lines : [];
    if (!lines.length) return jsonWithCors(req, { error: "Add at least one design line" }, { status: 400 });

    let total = 0;
    const normalized = lines.map((line) => {
      const qty = Math.max(1, Math.min(1000, Math.round(Number(line.quantity) || 1)));
      const rawUnit = Number(line.unitPriceRupees);
      const unit = Number.isFinite(rawUnit) && rawUnit > 0 ? Math.round(rawUnit * 100) / 100 : 0;
      const lineTotal = Math.round(unit * qty * 100) / 100;
      total += lineTotal;
      return {
        designId: String(line.designId || "").trim(),
        designName: String(line.designName || "").trim(),
        widthCm: Number(line.widthCm) || null,
        heightCm: Number(line.heightCm) || null,
        quantity: qty,
        unitPriceRupees: unit,
        lineTotalRupees: lineTotal,
      };
    });

    // Always derive total strictly from line sum (never trust client-supplied totalRupees)
    total = Math.round(total * 100) / 100;
    if (total <= 0) return jsonWithCors(req, { error: "Invalid quotation amount" }, { status: 400 });

    const db = getAdminDb();
    const bookingRef = db.doc(`wallPanelBookings/${bookingId}`);
    let customerId = "";
    let bookingCode = bookingId.slice(0, 8);

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(bookingRef);
      if (!snap.exists) throw Object.assign(new Error("Booking not found"), { status: 404 });
      const data = snap.data() || {};
      customerId = String(data.customerId || "");
      bookingCode = String(data.bookingCode || bookingCode);
      await assertAssignedWallPanelEmployee(caller, String(data.assignedEmployeeId || ""));
      assertWallPanelTransition(String(data.status), "QUOTATION_PENDING_CUSTOMER");
      tx.update(bookingRef, {
        status: "QUOTATION_PENDING_CUSTOMER",
        quotation: {
          lines: normalized,
          totalRupees: total,
          notes: String(body.notes || "").trim(),
          submittedAt: FieldValue.serverTimestamp(),
        },
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    const { notifyAdmins, notifyUser } = await import("@/lib/notifications/admin-notify");
    await Promise.all([
      customerId
        ? notifyUser({
            collection: "customers",
            uid: customerId,
            eventType: "wall_panel_quotation",
            type: "wall_panel",
            title: `Quotation Ready (${bookingCode})`,
            body: `Your Wall Panel quotation of ₹${total.toLocaleString("en-IN")} is ready for review.`,
            link: "/dashboard/bookings",
            data: { wallPanelBookingId: bookingId, bookingCode },
            dedupeKey: `wp_quote_${bookingId}_${total}`,
          }).catch(() => undefined)
        : Promise.resolve(),
      notifyAdmins({
        eventType: "wall_panel_quotation",
        category: "wall_panel",
        title: `Wall Panel Quotation Submitted (${bookingCode})`,
        body: `Quotation of ₹${total.toLocaleString("en-IN")} submitted by specialist.`,
        customerId: customerId || undefined,
        wallPanelBookingId: bookingId,
        link: "/wall-panels",
      }).catch(() => undefined),
    ]);

    return jsonWithCors(req, { ok: true, bookingId, totalRupees: total });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(req, { error: publicErrorMessage(err, "Could not submit quotation") }, { status });
  }
}
