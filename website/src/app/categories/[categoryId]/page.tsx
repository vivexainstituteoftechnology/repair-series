import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/container";
import { CategoryDetail } from "@/app/categories/[categoryId]/category-detail";
import { LocalSeoBreadcrumbs } from "@/components/seo/local-seo-breadcrumbs";
import { PageJsonLd } from "@/components/seo/json-ld";
import { resolveCategoryByPath } from "@/lib/catalog/resolve";
import { getDb } from "@/lib/firebase/firestore";
import { hasFirebaseWebConfig } from "@/lib/firebase/client";
import { getCityPath, SERVICE_CITIES, SITE_NAME, SITE_URL } from "@/lib/seo/site";
import { safeJsonLd } from "@/lib/seo/safe-json-ld";

type PageProps = {
  params: Promise<{ categoryId: string }>;
};

function categoryName(row: { name?: string; title?: string } | null) {
  return String(row?.name ?? row?.title ?? "Category").trim() || "Category";
}

function categoryDescription(
  row: {
    name?: string;
    title?: string;
    description?: string;
    desc?: string;
  } | null,
) {
  const explicit = String(row?.description ?? row?.desc ?? "").trim();
  if (explicit) return explicit.slice(0, 160);
  const name = categoryName(row);
  return `Explore ${name} services from Repair Series. Book verified technicians for same-day doorstep repair and maintenance in Gurugram, Hyderabad & Aligarh.`;
}

function humanizeSlug(slug: string) {
  return String(slug || "Category")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { categoryId } = await params;
  const fallbackTitle = humanizeSlug(categoryId);
  const fallbackDescription =
    "Browse doorstep appliance repair and home service categories from Repair Series.";

  try {
    if (!hasFirebaseWebConfig()) {
      return {
        title: fallbackTitle,
        description: fallbackDescription,
        alternates: { canonical: `${SITE_URL}/categories/${categoryId}` },
      };
    }
    const db = getDb();
    if (!db) {
      return {
        title: fallbackTitle,
        description: fallbackDescription,
        alternates: { canonical: `${SITE_URL}/categories/${categoryId}` },
      };
    }
    const row = await resolveCategoryByPath(db, categoryId);
    if (!row) {
      return {
        title: "Category Not Found",
        description: fallbackDescription,
      };
    }
    const name = categoryName(row);
    const description = categoryDescription(row);
    const title = `${name} | ${SITE_NAME}`;
    const path = `/categories/${categoryId}`;
    const image =
      String(
        (row as { icon?: string; image?: string }).icon ??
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
      alternates: { canonical: `${SITE_URL}/categories/${categoryId}` },
    };
  }
}

export default async function CategoryDetailPage({ params }: PageProps) {
  const { categoryId } = await params;
  let resolvedRow: Awaited<ReturnType<typeof resolveCategoryByPath>> | null = null;

  if (hasFirebaseWebConfig()) {
    const db = getDb();
    if (db) {
      try {
        const found = await resolveCategoryByPath(db, categoryId);
        if (!found) notFound();
        resolvedRow = found;
      } catch (err) {
        if ((err as { digest?: string })?.digest === "NEXT_HTTP_ERROR_FALLBACK;404") {
          throw err;
        }
      }
    }
  }

  const displayName = resolvedRow ? categoryName(resolvedRow) : humanizeSlug(categoryId);
  const displayDesc = categoryDescription(resolvedRow);
  const path = `/categories/${categoryId}`;

  const faqs = [
    {
      q: `How do I book ${displayName} services with Repair Series?`,
      a: `Pick the specific service inside ${displayName}, add it to your cart, confirm your doorstep address and 90-minute slot, and a verified technician arrives on time.`,
    },
    {
      q: `Do ${displayName} repairs carry warranty coverage?`,
      a: `Yes, all completed repair jobs include a 30-day service warranty, and genuine spare parts carry manufacturer/platform warranty.`,
    },
  ];

  const categoryServiceJsonLd = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: `${displayName} Services`,
    description: displayDesc,
    url: `${SITE_URL}${path}`,
    provider: {
      "@type": "LocalBusiness",
      name: SITE_NAME,
      url: SITE_URL,
      telephone: "+919311788877",
    },
    areaServed: SERVICE_CITIES.map((city) => ({ "@type": "City", name: city })),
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
        dangerouslySetInnerHTML={{ __html: safeJsonLd(categoryServiceJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(faqJsonLd) }}
      />
      <LocalSeoBreadcrumbs
        items={[
          { name: "Categories", url: "/categories" },
          { name: displayName, url: path },
        ]}
      />

      <CategoryDetail categoryIdOrSlug={categoryId} />

      <section className="mt-14 border-t border-slate-200 pt-10 space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-bold text-slate-900">
            Doorstep {displayName} across Gurugram, Hyderabad &amp; Aligarh
          </h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Verified technicians arrive equipped for diagnostics, minor part
            replacements, deep servicing, and safety checks with upfront pricing.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {SERVICE_CITIES.map((city) => (
              <Link
                key={city}
                href={getCityPath(city)}
                className="rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#C45508]/40 hover:text-[#9A4206]"
              >
                {displayName} in {city}
              </Link>
            ))}
            <Link
              href="/service-areas"
              className="rounded-full border border-[#C45508]/30 bg-[#FFF7ED] px-3.5 py-1.5 text-xs font-semibold text-[#9A4206] hover:bg-[#FDE7DD]"
            >
              View 188 Gurgaon Areas
            </Link>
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
