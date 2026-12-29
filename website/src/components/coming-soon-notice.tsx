"use client";

import Link from "next/link";
import { Clock, ArrowRight } from "lucide-react";

export function ComingSoonNotice({
  name,
  description = "We're getting this service ready for your area. Check back soon!",
  browseHref = "/services",
  browseLabel = "Browse Available Services",
  onClose,
  compact = false,
}: {
  name?: string;
  description?: string;
  browseHref?: string;
  browseLabel?: string;
  onClose?: () => void;
  compact?: boolean;
}) {
  return (
    <div
      className={
        compact
          ? "flex flex-col items-center px-5 py-10 text-center"
          : "mx-auto my-8 max-w-xl rounded-2xl border border-[#E2E8F0] bg-white px-6 py-12 text-center"
      }
    >
      <div className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-800">
        <Clock className="size-3.5 text-amber-600" />
        <span>Coming Soon</span>
      </div>

      <div className="mx-auto flex size-16 items-center justify-center rounded-2xl border border-[#FED7AA] bg-[#FFF7ED] text-[#C86A37]">
        <Clock className="size-8" strokeWidth={1.75} />
      </div>

      <h2 className="mt-5 text-xl font-extrabold tracking-tight text-[#0A0F1C] sm:text-2xl">
        This service is coming soon
      </h2>

      {name ? (
        <p className="mt-1.5 text-sm font-bold text-[#C86A37]">{name}</p>
      ) : null}

      <p className="mx-auto mt-2.5 max-w-sm text-sm leading-relaxed text-[#64748B]">
        {description}
      </p>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <Link
          href={browseHref}
          onClick={() => onClose?.()}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#C86A37] px-6 text-sm font-bold text-white transition-colors hover:bg-[#9A4206]"
        >
          <span>{browseLabel}</span>
          <ArrowRight className="size-4" />
        </Link>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
        ) : null}
      </div>
    </div>
  );
}
