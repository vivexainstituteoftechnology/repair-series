"use client";

import { useState } from "react";
import { ShieldCheck, XCircle, CheckCircle2 } from "lucide-react";
import { getAuthClient } from "@/lib/firebase/auth";
import { nativeSafeFetch } from "@/lib/capacitor-api";

type StartFallbackRequest = {
  id?: string;
  status?: string;
  requestedAt?: string;
  expiresAt?: string;
};

export function BookingStartFallbackApproval({
  bookingId,
  startFallbackRequest,
}: {
  bookingId: string;
  startFallbackRequest: StartFallbackRequest | null | undefined;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (
    !startFallbackRequest ||
    String(startFallbackRequest.status || "").toUpperCase() !== "PENDING_CUSTOMER_APPROVAL"
  ) {
    return null;
  }

  async function respond(decision: "approve" | "deny") {
    setBusy(true);
    setMsg(null);
    setError(null);
    try {
      const auth = getAuthClient();
      const token = await auth?.currentUser?.getIdToken().catch(() => null);
      if (!token) throw new Error("Please sign in to respond to this verification request.");

      const res = await nativeSafeFetch("/api/bookings/start-fallback/respond", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ bookingId, decision }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || "Could not submit your confirmation.");
      }
      setMsg(
        decision === "approve"
          ? "Confirmed! Your job has been started."
          : "Job start request denied. The partner cannot start without your approval.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to submit confirmation.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-[24px] border border-emerald-200 bg-emerald-50/80 p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-emerald-700" />
          <h2 className="text-lg font-bold text-emerald-950">
            Confirm Job Start (OTP Fallback)
          </h2>
        </div>
        <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
          Action Required
        </span>
      </div>

      <p className="mt-2 text-sm text-emerald-900">
        Your assigned partner reported that the SMS OTP was unavailable and verified the last 4 digits of your registered phone number. Please confirm only if the partner is physically present at your location and ready to begin.
      </p>

      {msg ? (
        <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
          <CheckCircle2 className="size-4" />
          {msg}
        </p>
      ) : null}
      {error ? (
        <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-red-700">
          <XCircle className="size-4" />
          {error}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => void respond("approve")}
          className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white transition-colors disabled:opacity-50"
        >
          {busy ? "Confirming..." : "Confirm & Start Job"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void respond("deny")}
          className="rounded-xl border border-emerald-300 bg-white px-5 py-2.5 text-sm font-bold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50"
        >
          Deny Request
        </button>
      </div>
    </div>
  );
}
