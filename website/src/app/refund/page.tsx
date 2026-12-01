import type { Metadata } from "next";
import { Container } from "@/components/container";
import { LocalSeoBreadcrumbs } from "@/components/seo/local-seo-breadcrumbs";
import { PageJsonLd } from "@/components/seo/json-ld";
import {
  CANCEL_FREE_HOURS,
  LATE_CANCEL_CHARGE_PERCENT,
} from "@/lib/booking/cancellationPolicy";
import { SITE_NAME, SITE_URL } from "@/lib/seo/site";

const PAGE_TITLE = "Refund & Cancellation Policy";
const PAGE_DESCRIPTION =
  "Repair Series refund and cancellation policy for appliance repair and home services — free cancellation up to 2 hours before your slot.";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/refund` },
  openGraph: {
    title: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
    url: `${SITE_URL}/refund`,
    siteName: SITE_NAME,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
  },
};

export default function RefundPage() {
  return (
    <Container className="py-12">
      <PageJsonLd
        title={`${PAGE_TITLE} | ${SITE_NAME}`}
        description={PAGE_DESCRIPTION}
        path="/refund"
      />
      <LocalSeoBreadcrumbs items={[{ name: "Refund Policy", url: "/refund" }]} />
      <h1 className="text-3xl font-semibold tracking-tight">
        Refund &amp; Cancellation Policy
      </h1>
      <p className="mt-3 max-w-3xl text-muted-foreground">
        Transparent cancellation and refund terms for doorstep appliance repair,
        home maintenance bookings, and spare parts supplied by Repair Series.
      </p>
      <div className="mt-8 max-w-3xl space-y-5 text-sm leading-relaxed text-[#475569]">
        <section className="space-y-1.5">
          <h2 className="text-base font-semibold text-[#0a0f1c]">
            1. Free Cancellation Window
          </h2>
          <p>
            You may cancel or reschedule your booking free of charge at least{" "}
            {CANCEL_FREE_HOURS} hours before the scheduled arrival window.
            Prepaid amounts for timely cancellations are refunded 100% to your
            original payment method.
          </p>
        </section>
        <section className="space-y-1.5">
          <h2 className="text-base font-semibold text-[#0a0f1c]">
            2. Late Cancellation &amp; Visiting Charges
          </h2>
          <p>
            Cancellations requested within {CANCEL_FREE_HOURS} hours of the
            scheduled slot incur a {LATE_CANCEL_CHARGE_PERCENT}% cancellation
            fee to compensate the dispatched technician. Standard inspection
            (₹199) is waived when you proceed with the repair on-site.
          </p>
        </section>
        <section className="space-y-1.5">
          <h2 className="text-base font-semibold text-[#0a0f1c]">
            3. Completed Repairs, Spare Parts &amp; Warranty
          </h2>
          <p>
            Completed labour and installed spare parts are covered by our 30-day
            service warranty rather than cash refunds. If an issue recurs within
            the warranty period, a technician will re-inspect and resolve it at
            no additional labour cost.
          </p>
        </section>
        <p>
          For payment disputes, duplicate charges, or refund status inquiries,
          email{" "}
          <a
            href="mailto:support@repairseries.in"
            className="font-medium text-[#C86A37] hover:text-[#A85028] hover:underline"
          >
            support@repairseries.in
          </a>{" "}
          with your booking ID.
        </p>
      </div>
    </Container>
  );
}
