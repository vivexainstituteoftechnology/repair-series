"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CalendarCheck,
  ChevronDown,
  ShieldCheck,
  Sparkles,
  UserCheck,
  ArrowRight,
} from "lucide-react";

const BOOKING_STEPS = [
  {
    step: "01",
    title: "Select Service & Slot",
    description:
      "Browse transparent, upfront service prices, choose your appliance variant, and pick a convenient 15-minute arrival slot.",
    icon: CalendarCheck,
  },
  {
    step: "02",
    title: "Verified Expert Dispatched",
    description:
      "A background-verified Repair Series technician trained for your appliance category is assigned and tracked live to your doorstep.",
    icon: UserCheck,
  },
  {
    step: "03",
    title: "Approve & Pay Seamlessly",
    description:
      "Review any diagnostic findings or spare parts before work begins, verify completion via OTP, and pay online or after completion.",
    icon: ShieldCheck,
  },
];

export function HowItWorksSection() {
  return (
    <section className="py-10 sm:py-12 border-t border-slate-200/80">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-7">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF7ED] text-[#C45508] border border-[#FED7AA] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider">
            <Sparkles className="size-3.5" />
            Simple Booking Process
          </span>
          <h2 className="mt-2.5 text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
            How Repair Series works
          </h2>
          <p className="mt-1 text-xs sm:text-sm font-medium text-slate-500">
            Book in under 60 seconds with clear pricing and real-time job tracking.
          </p>
        </div>

        <Link
          href="/services"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#C45508] hover:text-[#9A3412] transition-colors shrink-0"
        >
          <span>Browse all services</span>
          <ArrowRight className="size-4" />
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {BOOKING_STEPS.map((item) => (
          <div
            key={item.step}
            className="group relative rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-[0_4px_16px_rgba(0,0,0,0.02)] hover:border-[#FED7AA] hover:shadow-md transition-all duration-200"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex size-11 items-center justify-center rounded-xl bg-[#FFF7ED] text-[#C45508] border border-[#FED7AA] group-hover:scale-105 transition-transform">
                <item.icon className="size-5" />
              </div>
              <span className="text-2xl font-black text-slate-200 group-hover:text-[#FED7AA] transition-colors select-none">
                {item.step}
              </span>
            </div>
            <h3 className="text-base font-extrabold text-slate-900">{item.title}</h3>
            <p className="mt-1.5 text-xs sm:text-sm font-medium text-slate-600 leading-relaxed">
              {item.description}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function HomeFaqSection({
  faqs,
}: {
  faqs: Array<{ q: string; a: string }>;
}) {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  if (!faqs || faqs.length === 0) return null;

  return (
    <section className="py-10 sm:py-12 border-t border-slate-200/80">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-7">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#C45508]">
            Quick Answers
          </span>
          <h2 className="mt-1.5 text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
            Frequently asked questions
          </h2>
          <p className="mt-1 text-xs sm:text-sm font-medium text-slate-500">
            Everything you need to know about booking, pricing, and doorstep care.
          </p>
        </div>

        <div className="space-y-2.5">
          {faqs.map((faq, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div
                key={`${faq.q}-${idx}`}
                className={`rounded-2xl border transition-colors bg-white ${
                  isOpen ? "border-[#FED7AA] shadow-xs" : "border-slate-200/80"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                >
                  <span className="text-sm sm:text-[15px] font-bold text-slate-900">
                    {faq.q}
                  </span>
                  <ChevronDown
                    className={`size-4.5 shrink-0 text-slate-500 transition-transform duration-200 ${
                      isOpen ? "rotate-180 text-[#C45508]" : ""
                    }`}
                  />
                </button>
                {isOpen ? (
                  <div className="px-5 pb-4 pt-0 text-xs sm:text-sm font-medium text-slate-600 leading-relaxed border-t border-slate-100/80">
                    <p className="pt-3">{faq.a}</p>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
