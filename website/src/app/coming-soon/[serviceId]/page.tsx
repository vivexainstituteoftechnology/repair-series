import type { Metadata } from "next";
import { ComingSoonDetail } from "./coming-soon-detail";

export const metadata: Metadata = {
  title: "Upcoming Service | Repair Series",
  description: "Upcoming doorstep service launching soon on Repair Series.",
  robots: { index: false, follow: true },
};

export default async function ComingSoonPage({
  params,
}: {
  params: Promise<{ serviceId: string }>;
}) {
  const { serviceId } = await params;
  return <ComingSoonDetail serviceIdOrSlug={serviceId} />;
}

