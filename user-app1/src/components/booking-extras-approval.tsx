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
  status?: string;
  proposedAddOnServices?: ServiceChangeLine[];
  proposedAdditionalServices?: ServiceChangeLine[];
  proposedSpareParts?: ServiceChangeLine[];
  proposedNewTotal?: number;
  notes?: string;
  replacementService?: {
    serviceName?: string;
    price?: number;
    previousServiceName?: string;
    previousPrice?: number;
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

  if (!request || String(request.status).toLowerCase() !== "pending") return null;

  const replacement = request.replacementService;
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

  async function resolve(decision: "approved" | "rejected") {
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
        body: JSON.stringify({ bookingId, decision }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || "Could not update approval status.");
      }
      setMsg(decision === "approved" ? "Changes approved." : "Request declined.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed to submit decision.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-[24px] border border-amber-200 bg-amber-50 p-6 shadow-sm">
      <h2 className="text-lg font-bold text-amber-900">
        {request.isEdit
          ? "Partner updated requested items"
          : "Partner requested service / spare parts update"}
      </h2>
      {replacement ? (
        <div className="mt-3 rounded-xl bg-white/70 p-3 text-sm text-amber-950">
          <div className="text-xs font-bold uppercase tracking-wide text-amber-700">
            Main Service Update
          </div>
          <p className="mt-1">
            Replace <strong>{replacement.previousServiceName}</strong> (₹
            {Number(replacement.previousPrice) || 0}) with{" "}
            <strong>{replacement.serviceName}</strong> (₹{Number(replacement.price) || 0})
          </p>
        </div>
      ) : null}

      {serviceAddOns.length > 0 ? (
        <div className="mt-3">
          <div className="text-xs font-bold uppercase tracking-wide text-amber-800">
            Additional Services
          </div>
          <ul className="mt-1.5 space-y-1 text-sm text-amber-950">
            {serviceAddOns.map((e, i) => (
              <li key={i} className="flex justify-between">
                <span>
                  {e.name} {e.qty > 1 ? `× ${e.qty}` : ""}
                </span>
                <strong>₹{e.total}</strong>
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
              <li key={i} className="flex justify-between">
                <span>
                  {sp.name} {sp.qty > 1 ? `× ${sp.qty}` : ""}
                </span>
                <strong>₹{sp.total}</strong>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {Number(request.proposedNewTotal) > 0 ? (
        <div className="mt-3 flex items-center justify-between border-t border-amber-200 pt-2.5 text-sm font-bold text-amber-950">
          <span>Updated Booking Payable</span>
          <span>₹{Number(request.proposedNewTotal)}</span>
        </div>
      ) : null}

      {request.notes ? (
        <p className="mt-2 text-xs text-amber-900">Partner note: {request.notes}</p>
      ) : null}

      {msg ? <p className="mt-3 text-sm font-medium text-amber-900">{msg}</p> : null}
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
          onClick={() => void resolve("rejected")}
          className="rounded-xl border border-amber-300 bg-white px-5 py-2.5 text-sm font-bold text-amber-900 disabled:opacity-50"
        >
          Reject
        </button>
      </div>
    </div>
  );
}
