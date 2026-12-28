"use client";

import { doc, onSnapshot } from "firebase/firestore";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Container } from "@/components/container";
import { getDb } from "@/lib/firebase/firestore";
import { getAuthClient } from "@/lib/firebase/auth";

export default function WallPanelBookingDetailPage() {
  const params = useParams();
  const id = String(params?.id || "");
  const [booking, setBooking] = useState<Record<string, unknown> | null>(null);
  const [privateConsultOtp, setPrivateConsultOtp] = useState<string>("");
  const [privateDeliveryOtp, setPrivateDeliveryOtp] = useState<string>("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const db = getDb();
    if (!db || !id) return undefined;
    const u1 = onSnapshot(doc(db, "wallPanelBookings", id), (snap) => {
      setBooking(snap.exists() ? { id: snap.id, ...snap.data() } : null);
    });
    const u2 = onSnapshot(
      doc(db, "wallPanelBookings", id, "private", "consultationOtp"),
      (snap) => setPrivateConsultOtp(snap.exists() ? String(snap.data()?.otp || "") : ""),
      () => {},
    );
    const u3 = onSnapshot(
      doc(db, "wallPanelBookings", id, "private", "deliveryOtp"),
      (snap) => setPrivateDeliveryOtp(snap.exists() ? String(snap.data()?.otp || "") : ""),
      () => {},
    );
    return () => {
      u1();
      u2();
      u3();
    };
  }, [id]);

  const respond = async (decision: "ACCEPT" | "REJECT") => {
    const auth = getAuthClient();
    const token = await auth?.currentUser?.getIdToken();
    if (!token) return;
    setBusy(true);
    try {
      await fetch("/api/wall-panel/customer/quotation-response", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: id, decision }),
      });
    } finally {
      setBusy(false);
    }
  };

  if (!booking) {
    return (
      <Container className="py-10">
        <p>Loading…</p>
      </Container>
    );
  }

  const q = booking.quotation as { totalRupees?: number; lines?: Array<Record<string, unknown>> } | undefined;

  return (
    <Container className="max-w-lg py-10">
      <Link href="/wall-panel" className="text-sm font-semibold text-[#C86A37] hover:text-[#A85028]">
        ← Wall Panel
      </Link>
      <h1 className="mt-4 text-2xl font-bold">{String(booking.bookingCode || id)}</h1>
      <p className="text-neutral-600">Status: {String(booking.status || "")}</p>
      {privateConsultOtp || booking.consultationOtp ? (
        <div className="mt-4 rounded-xl border border-[#C86A37]/30 bg-[#FFF7ED] p-4 text-[#C86A37]">
          <p className="text-sm font-semibold text-[#0a0f1c]">Consultation OTP</p>
          <p className="text-3xl font-black tracking-widest text-[#C86A37]">
            {String(privateConsultOtp || booking.consultationOtp)}
          </p>
        </div>
      ) : null}
      {privateDeliveryOtp || booking.deliveryOtp ? (
        <div className="mt-4 rounded-xl border border-[#C86A37]/30 bg-[#FFF7ED] p-4 text-[#C86A37]">
          <p className="text-sm font-semibold text-[#0a0f1c]">Delivery OTP</p>
          <p className="text-3xl font-black tracking-widest text-[#C86A37]">
            {String(privateDeliveryOtp || booking.deliveryOtp)}
          </p>
        </div>
      ) : null}
      {booking.status === "QUOTATION_PENDING_CUSTOMER" && q?.totalRupees != null ? (
        <div className="mt-6 space-y-3 rounded-xl border p-4">
          <p className="text-lg font-bold">Quotation: ₹{Number(q.totalRupees).toFixed(2)}</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              className="flex-1 rounded-lg bg-neutral-500 py-2 text-white"
              onClick={() => void respond("REJECT")}
            >
              Reject
            </button>
            <button
              type="button"
              disabled={busy}
              className="flex-1 rounded-lg bg-[#C86A37] hover:bg-[#A85028] py-2 text-white font-semibold transition"
              onClick={() => void respond("ACCEPT")}
            >
              Accept
            </button>
          </div>
        </div>
      ) : null}
    </Container>
  );
}
