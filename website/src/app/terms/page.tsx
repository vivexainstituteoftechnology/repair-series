import type { Metadata } from "next";
import { Container } from "@/components/container";
import { CustomerLegalBody } from "@/components/legal/customer-legal-body";
import { LocalSeoBreadcrumbs } from "@/components/seo/local-seo-breadcrumbs";
import { PageJsonLd } from "@/components/seo/json-ld";
import { SITE_NAME, SITE_URL } from "@/lib/seo/site";

const PAGE_TITLE = "Terms & Conditions";
const PAGE_DESCRIPTION =
  "Repair Series terms of service for doorstep appliance repair, home maintenance bookings, warranty coverage, and payments.";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/terms` },
  openGraph: {
    title: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
    url: `${SITE_URL}/terms`,
    siteName: SITE_NAME,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
  },
};

export default function TermsPage() {
  return (
    <Container className="py-12">
      <PageJsonLd
        title={`${PAGE_TITLE} | ${SITE_NAME}`}
        description={PAGE_DESCRIPTION}
        path="/terms"
      />
      <LocalSeoBreadcrumbs items={[{ name: "Terms & Conditions", url: "/terms" }]} />
      <h1 className="text-3xl font-semibold tracking-tight">
        Terms &amp; Conditions
      </h1>
      <CustomerLegalBody kind="terms" />
    </Container>
  );
}
