import type { Metadata } from "next";
import Link from "next/link";
import { WifiOff } from "lucide-react";
import { Container } from "@/components/container";

export const metadata: Metadata = {
  title: "You are offline",
  description: "Reconnect to the internet to confirm your Repair Series booking.",
  robots: { index: false, follow: false },
};

export default function OfflineFallbackPage() {
  return (
    <Container className="py-16 sm:py-24">
      <div className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-[#FDE7DD] text-[#C45508]">
          <WifiOff className="size-7" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900">
          You&apos;re currently offline
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          You&apos;re currently offline. Please connect to the internet to confirm
          your booking or load uncached pages. Previously visited pages stay
          available for browsing.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center rounded-full bg-[#C45508] px-6 text-sm font-semibold text-white transition hover:bg-[#9A4206]"
          >
            Go Home
          </Link>
          <Link
            href="/services"
            className="inline-flex h-11 items-center justify-center rounded-full border border-slate-200 bg-white px-6 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
          >
            Saved Services
          </Link>
        </div>
      </div>
    </Container>
  );
}
