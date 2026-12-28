import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/container";
import { ServiceDetail } from "@/app/services/[serviceId]/service-detail";
import { LocalSeoBreadcrumbs } from "@/components/seo/local-seo-breadcrumbs";
import { PageJsonLd } from "@/components/seo/json-ld";
import { resolveServiceByPath } from "@/lib/catalog/resolve";
import { getDb } from "@/lib/firebase/firestore";
import { hasFirebaseWebConfig } from "@/lib/firebase/client";
import { getCityPath, SERVICE_CITIES, SITE_NAME, SITE_URL } from "@/lib/seo/site";
import { safeJsonLd } from "@/lib/seo/safe-json-ld";

type PageProps = {
  params: Promise<{ serviceId: string }>;
};

function serviceName(row: { name?: string; title?: string } | null) {
  return String(row?.name ?? row?.title ?? "Service").trim() || "Service";
}

function serviceDescription(
  row: {
    name?: string;
    title?: string;
    description?: string;
    desc?: string;
    shortDescription?: string;
  } | null,
) {
  const explicit = String(
    row?.description ?? row?.desc ?? row?.shortDescription ?? "",
  ).trim();
  if (explicit) return explicit.slice(0, 160);
  const name = serviceName(row);
  return `Book ${name} with Repair Series. Verified technicians, ₹199 inspection waived on repair, 30-day warranty, and same-day service in Gurugram, Hyderabad & Aligarh.`;
}

function humanizeSlug(slug: string) {
  return String(slug || "Service")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { serviceId } = await params;
  const fallbackTitle = humanizeSlug(serviceId);
  const fallbackDescription =
    "Book trusted doorstep appliance repair and home services with Repair Series across Gurugram, Hyderabad & Aligarh.";

  try {
    if (!hasFirebaseWebConfig()) {
      return {
        title: fallbackTitle,
        description: fallbackDescription,
        alternates: { canonical: `${SITE_URL}/services/${serviceId}` },
      };
    }
    const db = getDb();
    if (!db) {
      return {
        title: fallbackTitle,
        description: fallbackDescription,
        alternates: { canonical: `${SITE_URL}/services/${serviceId}` },
      };
    }
    const row = await resolveServiceByPath(db, serviceId);
    if (!row) {
      return {
        title: "Service Not Found",
        description: fallbackDescription,
      };
    }
    const name = serviceName(row);
    const description = serviceDescription(row);
    const title = `${name} | ${SITE_NAME}`;
    const path = `/services/${serviceId}`;
    const image =
      String(
        (row as { imageUrl?: string; image?: string }).imageUrl ??
          (row as { image?: string }).image ??
          "",
      ).trim() || undefined;

    return {
      title,
      description,
      alternates: { canonical: `${SITE_URL}${path}` },
      openGraph: {
        title,
        description,
        url: `${SITE_URL}${path}`,
        type: "website",
        siteName: SITE_NAME,
        ...(image ? { images: [{ url: image, alt: name }] } : {}),
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        ...(image ? { images: [image] } : {}),
      },
    };
  } catch {
    return {
      title: fallbackTitle,
      description: fallbackDescription,
      alternates: { canonical: `${SITE_URL}/services/${serviceId}` },
    };
  }
}

export default async function ServiceDetailPage({ params }: PageProps) {
  const { serviceId } = await params;
  let resolvedRow: (Awaited<ReturnType<typeof resolveServiceByPath>> & Record<string, unknown>) | null = null;

  if (hasFirebaseWebConfig()) {
    const db = getDb();
    if (db) {
      try {
        const found = await resolveServiceByPath(db, serviceId);
        if (!found) notFound();
        resolvedRow = found as Awaited<ReturnType<typeof resolveServiceByPath>> & Record<string, unknown>;
      } catch (err) {
        if ((err as { digest?: string })?.digest === "NEXT_HTTP_ERROR_FALLBACK;404") {
          throw err;
        }
      }
    }
  }

  const displayName = resolvedRow ? serviceName(resolvedRow) : humanizeSlug(serviceId);
  const displayDesc = serviceDescription(resolvedRow);
  const numericPrice = Number(resolvedRow?.price ?? 0);
  const path = `/services/${serviceId}`;
  const faqs = [
    {
      q: `What does ${displayName} include?`,
      a: `A background-verified Repair Series technician visits your doorstep, inspects the fault, shares an upfront rate-card estimate before starting work, uses genuine spare parts if needed, and performs post-service safety checks.`,
    },
    {
      q: `Is inspection free if I proceed with ${displayName}?`,
      a: `Yes. Our standard ₹199 visiting/inspection charge is adjusted when you confirm the repair during the same visit.`,
    },
    {
      q: `What warranty applies to ${displayName}?`,
      a: `All completed repairs include a 30-day Repair Series service warranty covering recurring faults on the serviced issue.`,
    },
  ];

  const serviceJsonLd = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: displayName,
    description: displayDesc,
    url: `${SITE_URL}${path}`,
    provider: {
      "@type": "LocalBusiness",
      name: SITE_NAME,
      url: SITE_URL,
      telephone: "+919311788877",
    },
    areaServed: SERVICE_CITIES.map((city) => ({ "@type": "City", name: city })),
    ...(numericPrice > 0
      ? {
          offers: {
            "@type": "Offer",
            priceCurrency: "INR",
            price: numericPrice,
            availability: "https://schema.org/InStock",
            url: `${SITE_URL}${path}`,
          },
        }
      : {}),
  };

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  return (
    <Container className="py-10 sm:py-12">
      <PageJsonLd title={`${displayName} | ${SITE_NAME}`} description={displayDesc} path={path} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(serviceJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(faqJsonLd) }}
      />
      <LocalSeoBreadcrumbs
        items={[
          { name: "Services", url: "/services" },
          { name: displayName, url: path },
        ]}
      />

      <ServiceDetail serviceIdOrSlug={serviceId} />

      <section className="mt-14 border-t border-slate-200 pt-10 space-y-8">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-bold text-slate-900">
              How {displayName} works
            </h2>
            <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal pl-5">
              <li>Book a convenient 90-minute doorstep arrival slot online.</li>
              <li>Verified technician inspects and shares transparent quote.</li>
              <li>Repair completed cleanly with safety verification check.</li>
              <li>Pay via UPI, card, or cash backed by 30-day warranty.</li>
            </ol>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-bold text-slate-900">
              Available cities &amp; coverage
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Book same-day {displayName.toLowerCase()} across all serviced hubs
              from 8:00 AM to 9:00 PM.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {SERVICE_CITIES.map((city) => (
                <Link
                  key={city}
                  href={getCityPath(city)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#C45508]/40 hover:text-[#9A4206]"
                >
                  {city}
                </Link>
              ))}
              <Link
                href="/service-areas"
                className="rounded-full border border-[#C45508]/30 bg-[#FFF7ED] px-3.5 py-1.5 text-xs font-semibold text-[#9A4206] hover:bg-[#FDE7DD]"
              >
                Gurgaon 188 Localities
              </Link>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-[#F8F6F4] p-6">
          <h2 className="text-lg font-bold text-slate-900">
            Frequently Asked Questions
          </h2>
          <div className="mt-4 space-y-2.5">
            {faqs.map((faq) => (
              <details
                key={faq.q}
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                <summary className="cursor-pointer font-semibold text-sm text-slate-900">
                  {faq.q}
                </summary>
                <p className="mt-2 text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {faq.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </Container>
  );
}
