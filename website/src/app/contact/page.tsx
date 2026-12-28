import type { Metadata } from "next";
import { Container } from "@/components/container";
import { ContactDetails } from "./contact-details";
import { LocalSeoBreadcrumbs } from "@/components/seo/local-seo-breadcrumbs";
import { PageJsonLd } from "@/components/seo/json-ld";
import { SITE_NAME, SITE_URL } from "@/lib/seo/site";
import { safeJsonLd } from "@/lib/seo/safe-json-ld";

const PAGE_TITLE = "Contact Repair Series Support";
const PAGE_DESCRIPTION =
  "Contact Repair Series customer care for appliance repair bookings, service warranty help, rescheduling, and wall panel consultations in Gurugram, Hyderabad, and Aligarh.";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/contact` },
  openGraph: {
    title: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
    url: `${SITE_URL}/contact`,
    siteName: SITE_NAME,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
  },
};

export default function ContactPage() {
  const contactPageSchema = {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    name: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
    url: `${SITE_URL}/contact`,
    mainEntity: {
      "@type": "Organization",
      name: SITE_NAME,
      url: SITE_URL,
      telephone: "+919311788877",
      areaServed: ["Gurugram", "Gurgaon", "Hyderabad", "Aligarh"],
    },
  };

  return (
    <Container className="py-12">
      <PageJsonLd
        title={`${PAGE_TITLE} | ${SITE_NAME}`}
        description={PAGE_DESCRIPTION}
        path="/contact"
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(contactPageSchema) }}
      />
      <LocalSeoBreadcrumbs items={[{ name: "Contact", url: "/contact" }]} />
      <h1 className="text-3xl font-semibold tracking-tight">Contact Repair Series</h1>
      <p className="mt-3 max-w-3xl text-muted-foreground">
        Need assistance with an upcoming appliance repair booking, rescheduling,
        warranty claim, or wall panel consultation? Reach our customer support
        desk daily from 8:00 AM to 9:00 PM across Gurugram, Hyderabad, and
        Aligarh.
      </p>
      <ContactDetails />
    </Container>
  );
}
