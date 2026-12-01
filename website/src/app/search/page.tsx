import type { Metadata } from "next";
import { buildDefaultDescription } from "@/lib/seo/site";
import SearchResultsClient from "./search-results";

export const metadata: Metadata = {
  title: "Search Home Services | Repair Series",
  description: buildDefaultDescription(),
  alternates: { canonical: "https://www.repairseries.in/search" },
  robots: { index: false, follow: true },
};

export default function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string }>;
}) {
  return <SearchResultsClient searchParams={searchParams} />;
}

