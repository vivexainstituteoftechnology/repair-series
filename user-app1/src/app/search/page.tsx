import type { Metadata } from "next";
import { Suspense } from "react";
import { buildDefaultDescription } from "@/lib/seo/site";
import SearchResultsClient from "./search-results";

export const metadata: Metadata = {
  title: "Search Services",
  description: buildDefaultDescription(),
  alternates: { canonical: "https://www.repairseries.in/search" },
};

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-slate-500">Loading search...</div>}>
      <SearchResultsClient />
    </Suspense>
  );
}

