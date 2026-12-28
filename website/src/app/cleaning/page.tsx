import type { Metadata } from "next";
import { CleaningPageClient } from "./cleaning-client";

export const metadata: Metadata = {
  title: "Cleaning Services | Repair Series",
  description:
    "Book professional home cleaning, chimney cleaning, kitchen & bathroom deep cleaning services with transparent pricing.",
  alternates: {
    canonical: "/cleaning",
  },
};

export default function CleaningPage() {
  return <CleaningPageClient />;
}
