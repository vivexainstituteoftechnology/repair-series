import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CheckCircle2, MapPin } from "lucide-react";
import { Container } from "@/components/container";
import { PageJsonLd } from "@/components/seo/json-ld";
import { LocalSeoBreadcrumbs } from "@/components/seo/local-seo-breadcrumbs";
import {
  buildCityLandingCopy,
  buildDefaultDescription,
  buildDefaultTitle,
  cityFromSlug,
  cityServiceTitle,
  citySlug,
  getCityPath,
  SEO_KEYWORDS,
  SERVICE_CITIES,
  SITE_NAME,
  SITE_URL,
  type ServiceCity,
} from "@/lib/seo/site";
import { safeJsonLd } from "@/lib/seo/safe-json-ld";

type PageProps = {
  params: Promise<{ city: string }>;
};

function getCityFaqs(city: ServiceCity) {
  return [
    {
      q: `How quickly can a Repair Series technician arrive in ${city}?`,
      a: `Same-day and next-day 90-minute doorstep slots are available across ${city} daily from 8:00 AM to 9:00 PM.`,
    },
    {
      q: `What are the visiting and inspection charges in ${city}?`,
      a: `Our standard doorstep inspection charge in ${city} is ₹199, which is waived off when you go ahead with the repair.`,
    },
    {
      q: `Do appliance repairs in ${city} include a service warranty?`,
      a: `Yes, every completed job carries a 30-day Repair Series service warranty, and eligible OEM spare parts carry up to 90 days warranty.`,
    },
    {
      q: `Can I cancel or reschedule my ${city} booking?`,
      a: `Yes, you can cancel or reschedule free of charge up to 2 hours before your scheduled arrival window.`,
    },
  ];
}

export function generateStaticParams() {
  return SERVICE_CITIES.map((city) => ({ city: citySlug(city) }));
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { city: raw } = await params;
  const city = cityFromSlug(raw);
  if (!city) {
    return {
      title: "City not found",
      description: buildDefaultDescription(),
    };
  }
  const title = buildDefaultTitle(city);
  const description = buildDefaultDescription(city);
  const path = getCityPath(city);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `${SITE_URL}${path}` },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}${path}`,
      type: "website",
      siteName: SITE_NAME,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

function CityJsonLd({ city }: { city: ServiceCity }) {
  const url = `${SITE_URL}${getCityPath(city)}`;
  const faqs = getCityFaqs(city);
  const business = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: `${SITE_NAME} — ${city}`,
    url,
    image: `${SITE_URL}/web-app-manifest-512x512.png`,
    telephone: "+919311788877",
    description: buildDefaultDescription(city),
    areaServed: { "@type": "City", name: city },
    serviceType: SEO_KEYWORDS,
    priceRange: "₹₹",
  };
  const servicesGraph = {
    "@context": "https://schema.org",
    "@graph": SEO_KEYWORDS.slice(0, 8).map((keyword) => ({
      "@type": "Service",
      name: `${keyword} in ${city}`,
      provider: { "@type": "LocalBusiness", name: SITE_NAME, url: SITE_URL },
      areaServed: { "@type": "City", name: city },
      description: `Verified doorstep ${keyword.toLowerCase()} in ${city} with 30-day warranty.`,
    })),
  };
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
  return (
    <>
      {[business, servicesGraph, faqSchema].map((block, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(block) }}
        />
      ))}
    </>
  );
}

export default async function CityLandingPage({ params }: PageProps) {
  const { city: raw } = await params;
  const city = cityFromSlug(raw);
  if (!city) notFound();

  const copy = buildCityLandingCopy(city);
  const path = getCityPath(city);
  const title = buildDefaultTitle(city);
  const description = buildDefaultDescription(city);
  const featured = SEO_KEYWORDS.slice(0, 8);
  const faqs = getCityFaqs(city);

  return (
    <div className="bg-white font-sans text-[#1e293b]">
      <PageJsonLd title={title} description={description} path={path} />
      <CityJsonLd city={city} />

      <section className="bg-gradient-to-br from-[#f8fafc] to-[#edf2f8] py-14 sm:py-20">
        <Container className="max-w-3xl">
          <LocalSeoBreadcrumbs items={[{ name: city, url: path }]} />
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/40 bg-white/90 px-4 py-2 text-sm font-medium text-[#0a0f1c] shadow-sm">
            <MapPin className="size-4 text-[#C86A37]" />
            Serving {city}
          </div>
          <h1 className="text-balance text-4xl font-bold tracking-tight text-[#0a0f1c] sm:text-5xl">
            {copy.headline}
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[#64748b]">
            {copy.intro}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/services"
              className="inline-flex h-12 items-center justify-center rounded-full bg-[#0a0f1c] px-7 text-sm font-semibold text-white transition hover:bg-[#162032]"
            >
              Browse services
            </Link>
            <Link
              href="/categories"
              className="inline-flex h-12 items-center justify-center rounded-full border border-gray-300 bg-white px-7 text-sm font-semibold text-[#1e293b] transition hover:bg-gray-50"
            >
              View categories
            </Link>
            {city === "Gurugram" ? (
              <Link
                href="/service-areas"
                className="inline-flex h-12 items-center justify-center rounded-full border border-[#C86A37]/30 bg-[#FFF7ED] px-7 text-sm font-semibold text-[#9A4206] transition hover:bg-[#FDE7DD]"
              >
                Explore 188 Gurgaon localities
              </Link>
            ) : null}
          </div>
        </Container>
      </section>

      <section className="border-b border-gray-100 py-16">
        <Container>
          <h2 className="text-2xl font-bold text-[#0a0f1c] sm:text-3xl">
            Why book Repair Series in {city}?
          </h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {copy.bullets.map((item) => (
              <li
                key={item}
                className="flex items-start gap-3 rounded-2xl border border-gray-100 bg-[#f8fafc] p-5"
              >
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-[#C86A37]" />
                <span className="text-sm font-medium text-[#1e293b]">{item}</span>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <section className="py-16">
        <Container>
          <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold text-[#0a0f1c] sm:text-3xl">
                Popular services in {city}
              </h2>
              <p className="mt-2 text-[#64748b]">
                Same-day AC, washing machine, RO, electrical &amp; more —
                book online in minutes.
              </p>
            </div>
            <Link
              href="/services"
              className="inline-flex items-center text-sm font-bold text-[#C86A37] hover:text-[#A85028] hover:underline"
            >
              All services <ArrowRight className="ml-1 size-4" />
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((service) => (
              <Link
                key={service}
                href="/services"
                className="rounded-2xl border border-gray-100 bg-[#f8fafc] p-4 transition hover:-translate-y-0.5 hover:border-[#C86A37]/30 hover:shadow-md"
              >
                <div className="font-bold text-[#0a0f1c]">
                  {cityServiceTitle(service, city)}
                </div>
                <div className="mt-1 text-xs font-semibold text-[#C86A37]">
                  Book now
                </div>
              </Link>
            ))}
          </div>
        </Container>
      </section>

      <section className="border-t border-gray-100 bg-[#f8fafc] py-16">
        <Container className="max-w-3xl">
          <h2 className="text-2xl font-bold text-[#0a0f1c] sm:text-3xl">
            Frequently Asked Questions in {city}
          </h2>
          <div className="mt-6 space-y-3">
            {faqs.map((faq) => (
              <details
                key={faq.q}
                className="group rounded-2xl border border-gray-200 bg-white p-4"
              >
                <summary className="flex cursor-pointer items-center justify-between font-semibold text-[#0a0f1c]">
                  <span>{faq.q}</span>
                  <span className="text-xs text-[#64748b] transition group-open:rotate-180">
                    ▼
                  </span>
                </summary>
                <p className="mt-3 border-t border-gray-100 pt-3 text-sm leading-relaxed text-[#475569]">
                  {faq.a}
                </p>
              </details>
            ))}
          </div>
        </Container>
      </section>

      <section className="bg-[#0a0f1c] py-14">
        <Container className="text-center">
          <h2 className="text-2xl font-bold text-white sm:text-3xl">
            Ready for doorstep service in {city}?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-[#94a3b8]">
            Choose a service, pick a slot, and a verified technician arrives at
            your home.
          </p>
          <Link
            href="/services"
            className="mt-8 inline-flex h-12 items-center justify-center rounded-full bg-[#C86A37] px-8 text-sm font-bold text-white transition hover:bg-[#A85028]"
          >
            Book a technician
          </Link>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            {SERVICE_CITIES.filter((c) => c !== city).map((other) => (
              <Link
                key={other}
                href={getCityPath(other)}
                className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/90 transition hover:bg-white/10"
              >
                Also in {other}
              </Link>
            ))}
          </div>
        </Container>
      </section>
    </div>
  );
}
