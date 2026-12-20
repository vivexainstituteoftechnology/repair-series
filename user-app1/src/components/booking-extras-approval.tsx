"use client";

import { useState } from "react";
import { getAuthClient } from "@/lib/firebase/auth";
import { nativeSafeFetch } from "@/lib/capacitor-api";

type ServiceChangeLine = {
  title?: string;
  name?: string;
  serviceName?: string;
  price?: number;
  unitPrice?: number;
  lineTotal?: number;
  quantity?: number;
};

type ApprovalRequest = {
  id?: string;
  status?: string;
  proposedAddOnServices?: ServiceChangeLine[];
  proposedAdditionalServices?: ServiceChangeLine[];
  proposedSpareParts?: ServiceChangeLine[];
  proposedNewTotal?: number;
  notes?: string;
  replacementService?: {
    serviceName?: string;
    variationName?: string | null;
    price?: number;
    previousServiceName?: string;
    previousVariationName?: string | null;
    previousPrice?: number;
    priceDifference?: number;
  };
  isEdit?: boolean;
};

export function BookingExtrasApproval({
  bookingId,
  request,
}: {
  bookingId: string;
  customerId: string;
  request: ApprovalRequest | null | undefined;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");

  if (!request || String(request.status).toLowerCase() !== "pending") return null;

  const replacement = request.replacementService;
  const origPrice = Number(replacement?.previousPrice) || 0;
  const reqPrice = Number(replacement?.price) || 0;
  const priceDiff =
    replacement?.priceDifference != null
      ? Number(replacement.priceDifference)
      : Math.round((reqPrice - origPrice) * 100) / 100;

  const serviceAddOns = [
    ...(request.proposedAddOnServices ?? []).map((r) => ({
      name: r.serviceName ?? r.name ?? "Add-on service",
      qty: Math.max(1, Number(r.quantity) || 1),
      total: Number(r.lineTotal ?? r.price) || 0,
    })),
    ...(request.proposedAdditionalServices ?? []).map((r) => {
      const qty = Math.max(1, Number(r.quantity) || 1);
      const unit = Number(r.unitPrice ?? r.price) || 0;
      return {
        name: r.title ?? r.serviceName ?? r.name ?? "Additional service",
        qty,
        total: Number(r.lineTotal) || unit * qty,
      };
    }),
  ];
  const spareParts = (request.proposedSpareParts ?? []).map((r) => {
    const qty = Math.max(1, Number(r.quantity) || 1);
    const unit = Number(r.unitPrice ?? r.price) || 0;
    return {
      name: r.title ?? r.serviceName ?? r.name ?? "Spare part",
      qty,
      total: Number(r.lineTotal) || unit * qty,
    };
  });

  async function resolve(decision: "approved" | "rejected", reasonText?: string) {
    setBusy(true);
    setMsg(null);
    try {
      const auth = getAuthClient();
      const token = await auth?.currentUser?.getIdToken().catch(() => null);
      if (!token) throw new Error("Please sign in to respond to this request.");

      const res = await nativeSafeFetch("/api/bookings/respond-changes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          bookingId,
          decision,
          ...(decision === "rejected" && reasonText?.trim()
            ? { rejectionReason: reasonText.trim() }
            : {}),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || "Could not update approval status.");
      }
      setMsg(decision === "approved" ? "Changes approved." : "Request declined.");
      setShowRejectBox(false);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed to submit decision.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-[24px] border border-amber-200 bg-amber-50 p-4 sm:p-6 shadow-sm overflow-hidden">
      <h2 className="text-base sm:text-lg font-bold text-amber-900 break-words">
        {request.isEdit
          ? "Partner updated requested items"
          : "Partner requested service / spare parts update"}
      </h2>
      {replacement ? (
        <div className="mt-3 rounded-xl bg-white/80 p-3.5 text-sm text-amber-950 space-y-2.5 border border-amber-200/70">
          <div className="text-xs font-bold uppercase tracking-wide text-amber-700">
            Main Service Update
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-lg bg-amber-50/70 p-2.5 border border-amber-100">
              <div className="text-[11px] font-bold uppercase tracking-wide text-amber-700">
                Original
              </div>
              <div className="mt-0.5 font-semibold text-amber-950 break-words">
                {replacement.previousServiceName || "Original Service"}
              </div>
              {replacement.previousVariationName ? (
                <div className="text-xs text-amber-800 break-words">
                  Variation: {replacement.previousVariationName}
                </div>
              ) : null}
              <div className="mt-1 text-xs font-bold text-amber-900">
                Price: ₹{origPrice}
              </div>
            </div>
            <div className="rounded-lg bg-white p-2.5 border border-amber-200">
              <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                Requested
              </div>
              <div className="mt-0.5 font-semibold text-amber-950 break-words">
                {replacement.serviceName || "Replacement Service"}
              </div>
              {replacement.variationName ? (
                <div className="text-xs text-amber-800 break-words">
                  Variation: {replacement.variationName}
                </div>
              ) : null}
              <div className="mt-1 text-xs font-bold text-amber-900">
                Price: ₹{reqPrice}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs font-bold text-amber-950">
            <span>Price Difference</span>
            <span className={priceDiff > 0 ? "text-rose-700" : priceDiff < 0 ? "text-emerald-700" : "text-amber-900"}>
              {priceDiff > 0 ? `+₹${priceDiff}` : priceDiff < 0 ? `-₹${Math.abs(priceDiff)}` : "₹0"}
            </span>
          </div>
        </div>
      ) : null}

      {serviceAddOns.length > 0 ? (
        <div className="mt-3">
          <div className="text-xs font-bold uppercase tracking-wide text-amber-800">
            Additional Services
          </div>
          <ul className="mt-1.5 space-y-1 text-sm text-amber-950">
            {serviceAddOns.map((e, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span className="min-w-0 break-words">
                  {e.name} {e.qty > 1 ? `× ${e.qty}` : ""}
                </span>
                <strong className="shrink-0">₹{e.total}</strong>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {spareParts.length > 0 ? (
        <div className="mt-3">
          <div className="text-xs font-bold uppercase tracking-wide text-amber-800">
            Spare Parts
          </div>
          <ul className="mt-1.5 space-y-1 text-sm text-amber-950">
            {spareParts.map((sp, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span className="min-w-0 break-words">
                  {sp.name} {sp.qty > 1 ? `× ${sp.qty}` : ""}
                </span>
                <strong className="shrink-0">₹{sp.total}</strong>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {Number(request.proposedNewTotal) > 0 ? (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-amber-200 pt-2.5 text-sm font-bold text-amber-950">
          <span>Updated Booking Payable</span>
          <span className="shrink-0">₹{Number(request.proposedNewTotal)}</span>
        </div>
      ) : null}

      {request.notes ? (
        <p className="mt-2 text-xs text-amber-900 break-words">
          Reason / Partner note: {request.notes}
        </p>
      ) : null}

      {msg ? <p className="mt-3 text-sm font-medium text-amber-900 break-words">{msg}</p> : null}

      {showRejectBox ? (
        <div className="mt-4 space-y-2.5 rounded-xl border border-amber-200 bg-white/80 p-3">
          <label className="block text-xs font-semibold text-amber-900">
            Reason for rejecting (optional)
          </label>
          <textarea
            rows={2}
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            placeholder="e.g. Price is too high, please send another option"
            className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm text-amber-950 focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void resolve("rejected", rejectionReason)}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              {busy ? "Submitting..." : "Confirm Rejection"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowRejectBox(false)}
              className="rounded-xl border border-amber-300 bg-white px-4 py-2 text-xs font-semibold text-amber-900"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void resolve("approved")}
            className="rounded-xl bg-[#C86A37] hover:bg-[#A85028] px-5 py-2.5 text-sm font-bold text-white transition-colors disabled:opacity-50"
          >
            {busy ? "Updating..." : "Approve Updates"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowRejectBox(true)}
            className="rounded-xl border border-amber-300 bg-white px-5 py-2.5 text-sm font-bold text-amber-900 disabled:opacity-50"
          >
            Reject
          </button>
        </div>
      )}
    </div>
  );
}
