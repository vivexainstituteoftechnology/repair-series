import type { Metadata } from "next";
import { Container } from "@/components/container";
import { CustomerLegalBody } from "@/components/legal/customer-legal-body";
import { LocalSeoBreadcrumbs } from "@/components/seo/local-seo-breadcrumbs";
import { PageJsonLd } from "@/components/seo/json-ld";
import { SITE_NAME, SITE_URL } from "@/lib/seo/site";

const PAGE_TITLE = "Privacy Policy";
const PAGE_DESCRIPTION =
  "Learn how Repair Series collects, uses, and protects your phone number, address, booking details, and payment data.";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/privacy-policy` },
  openGraph: {
    title: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
    url: `${SITE_URL}/privacy-policy`,
    siteName: SITE_NAME,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
  },
};

export default function PrivacyPolicyPage() {
  return (
    <Container className="py-12">
      <PageJsonLd
        title={`${PAGE_TITLE} | ${SITE_NAME}`}
        description={PAGE_DESCRIPTION}
        path="/privacy-policy"
      />
      <LocalSeoBreadcrumbs items={[{ name: "Privacy Policy", url: "/privacy-policy" }]} />
      <h1 className="text-3xl font-semibold tracking-tight">Privacy Policy</h1>
      <CustomerLegalBody kind="privacy" />
    </Container>
  );
}
