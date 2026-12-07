"use client";

import { useState } from "react";
import { getAuthClient } from "@/lib/firebase/auth";
import { nativeSafeFetch } from "@/lib/capacitor-api";

type PauseRequest = {
  status?: string;
  reason?: string;
  notes?: string;
  damagedPartImageUrl?: string;
  expectedReturnDate?: string;
  expectedReturnSlotLabel?: string;
};

export function BookingPauseApproval({
  bookingId,
  pauseRequest,
}: {
  bookingId: string;
  pauseRequest: PauseRequest | null | undefined;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!pauseRequest || String(pauseRequest.status || "").toUpperCase() !== "PENDING") {
    return null;
  }

  async function respond(decision: "approve" | "reject") {
    setBusy(true);
    setMsg(null);
    try {
      const auth = getAuthClient();
      const token = await auth?.currentUser?.getIdToken().catch(() => null);
      if (!token) throw new Error("Please sign in to respond to this pause request.");

      const res = await nativeSafeFetch("/api/bookings/pause-response", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ bookingId, decision }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || "Could not submit your pause decision.");
      }
      setMsg(
        decision === "approve"
          ? "Job pause & return schedule confirmed."
          : "Pause request declined. Partner notified.",
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed to submit response.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-[24px] border border-purple-200 bg-purple-50/70 p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-purple-950">
          Partner Requested to Pause Service
        </h2>
        <span className="rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-800">
          Approval Needed
        </span>
      </div>

      <p className="mt-2 text-sm text-purple-900">
        <strong>Reason:</strong> {pauseRequest.reason || "Spare part or follow-up required"}
      </p>
      {pauseRequest.notes ? (
        <p className="mt-1 text-xs text-purple-800">{pauseRequest.notes}</p>
      ) : null}

      <div className="mt-3 rounded-xl bg-white/80 p-3 text-sm text-purple-950">
        <div className="text-xs font-semibold uppercase tracking-wide text-purple-700">
          Proposed Return Slot
        </div>
        <div className="mt-0.5 font-bold">
          {pauseRequest.expectedReturnDate} · {pauseRequest.expectedReturnSlotLabel}
        </div>
      </div>

      {pauseRequest.damagedPartImageUrl ? (
        <div className="mt-3">
          <div className="mb-1 text-xs font-semibold text-purple-800">
            Inspection Photo Uploaded by Partner
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={pauseRequest.damagedPartImageUrl}
            alt="Damaged part inspection evidence"
            className="max-h-56 w-full rounded-xl border border-purple-200 object-cover"
          />
        </div>
      ) : null}

      {msg ? <p className="mt-3 text-sm font-medium text-purple-900">{msg}</p> : null}

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => void respond("approve")}
          className="rounded-xl bg-[#C45508] hover:bg-[#9A4206] px-5 py-2.5 text-sm font-bold text-white transition-colors disabled:opacity-50"
        >
          {busy ? "Confirming..." : "Approve Pause & Return Slot"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void respond("reject")}
          className="rounded-xl border border-purple-300 bg-white px-5 py-2.5 text-sm font-bold text-purple-900 disabled:opacity-50"
        >
          Decline
        </button>
      </div>
    </div>
  );
}
