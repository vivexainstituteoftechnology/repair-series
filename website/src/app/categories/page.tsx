import type { Metadata } from "next";
import { Container } from "@/components/container";
import { CategoriesGrid } from "@/app/categories/categories-grid";
import { PromoBannerSection } from "@/components/home/promo-banner";
import { LocalSeoBreadcrumbs } from "@/components/seo/local-seo-breadcrumbs";
import { PageJsonLd } from "@/components/seo/json-ld";
import { SITE_NAME, SITE_URL } from "@/lib/seo/site";

const PAGE_TITLE = "Home & Appliance Repair Categories";
const PAGE_DESCRIPTION =
  "Browse verified doorstep home & appliance repair categories across Gurugram, Hyderabad, and Aligarh — AC, washing machine, refrigerator, microwave, RO purifier, and more.";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/categories` },
  openGraph: {
    title: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
    url: `${SITE_URL}/categories`,
    siteName: SITE_NAME,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
  },
};

export default function CategoriesPage() {
  return (
    <Container className="py-12">
      <PageJsonLd
        title={`${PAGE_TITLE} | ${SITE_NAME}`}
        description={PAGE_DESCRIPTION}
        path="/categories"
      />
      <LocalSeoBreadcrumbs items={[{ name: "Categories", url: "/categories" }]} />
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Service Categories</h1>
        <p className="max-w-3xl text-muted-foreground">
          Choose a service category below for same-day doorstep repair and
          maintenance in Gurugram, Hyderabad, and Aligarh. Standard ₹199
          inspection charge is waived on repair, backed by a 30-day service
          warranty.
        </p>
      </div>
      <div className="mt-6">
        <PromoBannerSection section="categories" />
      </div>
      <CategoriesGrid />
    </Container>
  );
}

