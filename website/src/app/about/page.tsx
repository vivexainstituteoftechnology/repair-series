import type { Metadata } from "next";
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
import { LocalSeoBreadcrumbs } from "@/components/seo/local-seo-breadcrumbs";
import { PageJsonLd } from "@/components/seo/json-ld";
import { SITE_NAME, SITE_URL } from "@/lib/seo/site";
import { safeJsonLd } from "@/lib/seo/safe-json-ld";

const PAGE_TITLE = "About Repair Series";
const PAGE_DESCRIPTION =
  "Learn about Repair Series and our mission to deliver verified doorstep appliance repair, transparent pricing, and 30-day warranty across Gurugram, Hyderabad & Aligarh.";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/about` },
  openGraph: {
    title: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
    url: `${SITE_URL}/about`,
    siteName: SITE_NAME,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
  },
};

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: "Background-Verified Experts",
    desc: "Every technician goes through identity verification, tool readiness checks, and skill screening.",
  },
  {
    icon: Handshake,
    title: "Upfront Rate Cards",
    desc: "Know the inspection & repair price clearly before booking or approving any spare part change.",
  },
  {
    icon: Clock,
    title: "Slot-Guaranteed Arrivals",
    desc: "Book exact 30–90 minute windows with live OTP doorstep verification and real-time updates.",
  },
  {
    icon: Award,
    title: "30-Day Service Warranty",
    desc: "Every completed repair is covered by our free follow-up revisit protection for complete peace of mind.",
  },
];

const STEPS = [
  { step: "1", title: "Pick Service", desc: "Select your appliance issue & upfront variation." },
  { step: "2", title: "Choose Slot", desc: "Select exact address & a convenient time slot." },
  { step: "3", title: "OTP Verification", desc: "Share the arrival OTP when our partner visits." },
  { step: "4", title: "Worry-Free Care", desc: "Clean repair backed by our 30-day warranty." },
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
  const aboutSchema = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
    url: `${SITE_URL}/about`,
    mainEntity: {
      "@type": "LocalBusiness",
      name: SITE_NAME,
      url: SITE_URL,
      founder: { "@type": "Person", name: "Devesh Kumar" },
      areaServed: ["Gurugram", "Gurgaon", "Hyderabad", "Aligarh"],
    },
  };

  return (
    <div className="min-h-screen bg-[#F8F6F4] pb-12 text-[#1e293b] md:bg-white">
      <PageJsonLd
        title={`${PAGE_TITLE} | ${SITE_NAME}`}
        description={PAGE_DESCRIPTION}
        path="/about"
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(aboutSchema) }}
      />

      {/* Top Brand Story Hero */}
      <section className="bg-gradient-to-b from-[#FFF7ED] via-[#FFF9F4] to-[#F8F6F4] pt-6 pb-10 md:to-white md:pt-12 md:pb-14">
        <Container className="max-w-5xl">
          <div className="mb-3 hidden md:flex">
            <LocalSeoBreadcrumbs items={[{ name: "About Us", url: "/about" }]} />
          </div>

          <div className="rounded-[28px] border border-orange-200/80 bg-white p-6 shadow-sm sm:p-10">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C86A37]/25 bg-[#FFF7ED] px-3 py-1 text-xs font-extrabold text-[#C86A37]">
              <Sparkles className="size-3.5" /> Trusted Home Care Platform
            </span>

            <h1 className="mt-4 text-balance text-2xl font-black tracking-tight text-[#0a0f1c] sm:text-4xl lg:text-5xl">
              Making Doorstep Appliance Repair{" "}
              <span className="text-[#C86A37]">Transparent &amp; Reliable.</span>
            </h1>

            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#64748b] sm:text-base">
              Repair Series connects households across Gurugram, Hyderabad, and Aligarh with
              verified technicians, upfront pricing, OTP-secured service starts, and a 30-day warranty.
            </p>

            <div className="mt-6 grid grid-cols-3 gap-2.5 sm:max-w-lg sm:gap-4">
              <div className="rounded-2xl bg-[#FFF7ED] p-3 text-center">
                <div className="text-lg font-black text-[#C86A37] sm:text-2xl">30-Day</div>
                <div className="text-[11px] font-semibold text-slate-600 sm:text-xs">Warranty</div>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3 text-center">
                <div className="text-lg font-black text-[#0a0f1c] sm:text-2xl">100%</div>
                <div className="text-[11px] font-semibold text-slate-600 sm:text-xs">Verified Pros</div>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3 text-center">
                <div className="text-lg font-black text-[#0a0f1c] sm:text-2xl">3 Cities</div>
                <div className="text-[11px] font-semibold text-slate-600 sm:text-xs">Live Service</div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/services"
                className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-[#C86A37] px-6 text-sm font-bold text-white shadow-sm transition hover:bg-[#A85028] sm:flex-none"
              >
                Explore Services <ArrowRight className="ml-1.5 size-4" />
              </Link>
              <Link
                href="/contact"
                className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-slate-200 bg-white px-6 text-sm font-bold text-[#0a0f1c] transition hover:bg-slate-50 sm:flex-none"
              >
                Contact Support
              </Link>
            </div>
          </div>
        </Container>
      </section>

      <Container className="max-w-5xl space-y-6">
        {/* Core Values / Why Repair Series */}
        <section>
          <h2 className="mb-3 text-lg font-extrabold text-[#0a0f1c] sm:text-2xl">
            Why Families Trust Repair Series
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {HIGHLIGHTS.map((item) => (
              <div
                key={item.title}
                className="flex items-start gap-3.5 rounded-[22px] border border-slate-200/80 bg-white p-4 shadow-2xs sm:p-5"
              >
                <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[#FFF7ED] text-[#C86A37]">
                  <item.icon className="size-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#0a0f1c] sm:text-base">{item.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#64748b] sm:text-sm">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* What We Repair */}
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-2xs sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold text-[#0a0f1c] sm:text-xl">
              What We Repair &amp; Service
            </h2>
            <Link href="/services" className="text-xs font-bold text-[#C86A37] hover:underline">
              View All &rarr;
            </Link>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {CORE_SERVICES.map((srv) => (
              <Link
                key={srv}
                href="/services"
                className="flex items-center gap-2.5 rounded-2xl border border-slate-100 bg-slate-50/70 px-3.5 py-3 text-xs font-bold text-[#0a0f1c] transition hover:border-[#C86A37]/30 hover:bg-[#FFF7ED]/50 sm:text-sm"
              >
                <Wrench className="size-4 shrink-0 text-[#C86A37]" />
                <span>{srv}</span>
              </Link>
            ))}
          </div>
        </section>

        {/* How It Works */}
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-2xs sm:p-6">
          <h2 className="text-lg font-extrabold text-[#0a0f1c] sm:text-xl">How It Works</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {STEPS.map((st) => (
              <div
                key={st.step}
                className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5"
              >
                <span className="inline-flex size-6 items-center justify-center rounded-full bg-[#C86A37] text-xs font-black text-white">
                  {st.step}
                </span>
                <div className="mt-2 text-xs font-bold text-[#0a0f1c] sm:text-sm">
                  {st.title}
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-[#64748b] sm:text-xs">
                  {st.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Founder Note */}
        <section className="rounded-[24px] border border-orange-200/70 bg-white p-5 shadow-2xs sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
            <div className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#C86A37] to-[#8F4318] text-xl font-black text-white shadow-sm sm:size-20 sm:text-2xl">
              DK
            </div>
            <div>
              <span className="inline-block rounded-full bg-[#FFF7ED] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#C86A37]">
                Leadership
              </span>
              <h2 className="mt-1 text-xl font-extrabold text-[#0a0f1c] sm:text-2xl">
                Devesh Kumar — Founder
              </h2>
              <p className="mt-2 border-l-3 border-[#C86A37] pl-3 text-xs italic leading-relaxed text-[#475569] sm:text-sm">
                &ldquo;We started Repair Series to bring honesty, fair rate cards, and reliable workmanship back to doorstep home care — without guesswork or hidden charges.&rdquo;
              </p>
            </div>
          </div>
        </section>

        {/* Service Coverage & Final CTA */}
        <section className="rounded-[24px] bg-[#0a0f1c] p-6 text-white sm:p-8">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                <MapPin className="size-3.5" /> Active Cities
              </div>
              <h2 className="mt-1 text-xl font-extrabold sm:text-2xl">
                Serving Gurugram, Hyderabad &amp; Aligarh
              </h2>
              <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="size-3.5 text-emerald-400" /> Verified Partners
                </span>
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="size-3.5 text-emerald-400" /> Pay Online or After Service
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/services"
                className="inline-flex h-11 items-center justify-center rounded-full bg-[#C86A37] px-6 text-sm font-bold text-white transition hover:bg-[#A85028]"
              >
                Book a Service <ArrowRight className="ml-1.5 size-4" />
              </Link>
              <Link
                href="/contact"
                className="inline-flex h-11 items-center justify-center rounded-full border border-white/25 px-5 text-sm font-bold text-white transition hover:bg-white/10"
              >
                Support
              </Link>
            </div>
          </div>
        </section>
      </Container>
    </div>
  );
}
