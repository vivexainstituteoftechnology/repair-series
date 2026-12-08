import Link from "next/link";
import { Container } from "@/components/container";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Handshake,
  MapPin,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";

export const metadata = {
  title: "About Us | Repair Series",
  description:
    "Learn about Repair Series and our mission to deliver verified doorstep appliance repair across Gurugram, Hyderabad & Aligarh.",
};

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: "Background-Verified Experts",
    desc: "Every technician completes identity checks, tool readiness verification, and skill screening.",
  },
  {
    icon: Handshake,
    title: "Upfront Rate Cards",
    desc: "Clear transparent pricing shown before booking or approving any additional work.",
  },
  {
    icon: Clock,
    title: "Slot-Guaranteed Arrivals",
    desc: "Choose convenient 30–90 minute arrival windows with OTP-secured job start.",
  },
  {
    icon: Award,
    title: "30-Day Service Warranty",
    desc: "Free revisit support on covered repairs for complete peace of mind.",
  },
];

const STEPS = [
  { step: "1", title: "Pick Service", desc: "Select appliance & variation" },
  { step: "2", title: "Choose Slot", desc: "Exact address & time window" },
  { step: "3", title: "OTP Check-In", desc: "Verify partner at doorstep" },
  { step: "4", title: "Pay & Warranty", desc: "Protected by 30-day warranty" },
];

const CORE_SERVICES = [
  "Split & Window AC Service",
  "Washing Machine Repair",
  "Refrigerator & Freezer Care",
  "RO Water Purifier Service",
  "Kitchen Chimney Cleaning",
  "Microwave, Geyser & TV Repair",
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-[#F8F6F4] pb-12 text-[#1e293b]">
      {/* App Hero Card */}
      <section className="pt-4 pb-6 sm:pt-8">
        <Container className="max-w-4xl">
          <div className="rounded-[28px] border border-orange-200/80 bg-white p-6 shadow-xs sm:p-9">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C86A37]/25 bg-[#FFF7ED] px-3 py-1 text-xs font-extrabold text-[#C86A37]">
              <Sparkles className="size-3.5" /> Repair Series Home Care
            </span>

            <h1 className="mt-4 text-balance text-2xl font-black tracking-tight text-[#0a0f1c] sm:text-4xl">
              Honest, Reliable Doorstep Repair{" "}
              <span className="text-[#C86A37]">When You Need It.</span>
            </h1>

            <p className="mt-3 text-sm leading-relaxed text-[#64748b] sm:text-base">
              Repair Series connects households in Gurugram, Hyderabad, and Aligarh with
              verified technicians, standard pricing, OTP-protected visits, and a 30-day warranty.
            </p>

            <div className="mt-5 grid grid-cols-3 gap-2.5 sm:max-w-md sm:gap-3">
              <div className="rounded-2xl bg-[#FFF7ED] p-3 text-center">
                <div className="text-base font-black text-[#C86A37] sm:text-xl">30-Day</div>
                <div className="text-[11px] font-semibold text-slate-600">Warranty</div>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3 text-center">
                <div className="text-base font-black text-[#0a0f1c] sm:text-xl">100%</div>
                <div className="text-[11px] font-semibold text-slate-600">Verified</div>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3 text-center">
                <div className="text-base font-black text-[#0a0f1c] sm:text-xl">3 Cities</div>
                <div className="text-[11px] font-semibold text-slate-600">Covered</div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2.5">
              <Link
                href="/services"
                className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-[#C86A37] px-5 text-sm font-bold text-white shadow-xs transition active:scale-[0.98] hover:bg-[#A85028] sm:flex-none"
              >
                Book a Service <ArrowRight className="ml-1.5 size-4" />
              </Link>
              <Link
                href="/contact"
                className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-slate-200 bg-white px-5 text-sm font-bold text-[#0a0f1c] transition active:scale-[0.98] hover:bg-slate-50 sm:flex-none"
              >
                Support
              </Link>
            </div>
          </div>
        </Container>
      </section>

      <Container className="max-w-4xl space-y-5">
        {/* Highlights */}
        <section>
          <h2 className="mb-3 text-base font-extrabold text-[#0a0f1c] sm:text-xl">
            Why Repair Series
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {HIGHLIGHTS.map((item) => (
              <div
                key={item.title}
                className="flex items-start gap-3 rounded-[22px] border border-slate-200/80 bg-white p-4 shadow-2xs"
              >
                <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[#FFF7ED] text-[#C86A37]">
                  <item.icon className="size-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#0a0f1c]">{item.title}</h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#64748b]">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Services Overview */}
        <section className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-[#0a0f1c] sm:text-lg">
              What We Repair
            </h2>
            <Link href="/services" className="text-xs font-bold text-[#C86A37]">
              Browse All &rarr;
            </Link>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {CORE_SERVICES.map((srv) => (
              <Link
                key={srv}
                href="/services"
                className="flex items-center gap-2.5 rounded-2xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs font-bold text-[#0a0f1c]"
              >
                <Wrench className="size-4 shrink-0 text-[#C86A37]" />
                <span>{srv}</span>
              </Link>
            ))}
          </div>
        </section>

        {/* How It Works */}
        <section className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-2xs">
          <h2 className="text-base font-extrabold text-[#0a0f1c] sm:text-lg">
            4-Step Process
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {STEPS.map((st) => (
              <div key={st.step} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                <span className="inline-flex size-6 items-center justify-center rounded-full bg-[#C86A37] text-xs font-black text-white">
                  {st.step}
                </span>
                <div className="mt-1.5 text-xs font-bold text-[#0a0f1c]">{st.title}</div>
                <p className="mt-0.5 text-[11px] text-[#64748b]">{st.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Founder */}
        <section className="rounded-[24px] border border-orange-200/70 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-4">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#C86A37] to-[#8F4318] text-lg font-black text-white">
              DK
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#C86A37]">
                Founder
              </span>
              <h2 className="text-base font-extrabold text-[#0a0f1c] sm:text-lg">
                Devesh Kumar
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#64748b]">
                Committed to fair rate cards, genuine OEM spare parts, and punctual service across our cities.
              </p>
            </div>
          </div>
        </section>

        {/* Cities Footer Banner */}
        <section className="rounded-[24px] bg-[#0a0f1c] p-5 text-white">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                <MapPin className="size-3.5" /> Active Cities
              </div>
              <div className="mt-1 text-base font-extrabold">
                Gurugram, Hyderabad &amp; Aligarh
              </div>
              <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="size-3.5 text-emerald-400" /> Same-Day Slots
                </span>
              </div>
            </div>
            <Link
              href="/services"
              className="inline-flex h-10 items-center justify-center rounded-full bg-[#C86A37] px-5 text-xs font-bold text-white"
            >
              Book Now <ArrowRight className="ml-1 size-3.5" />
            </Link>
          </div>
        </section>
      </Container>
    </div>
  );
}
