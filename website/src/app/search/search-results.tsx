"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { Container } from "@/components/container";
import { UrbanServiceCard } from "@/components/services/urban-service-card";
import { useCatalog } from "@/context/catalog-context";
import { getCategoryPath } from "@/lib/catalog/slug";
import { searchCatalog } from "@/lib/search/catalog-search";
import { SectionPromoBanner } from "@/components/home/promo-banner";

export default function SearchResultsClient({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string }>;
}) {
  const router = useRouter();
  const { q: rawQ, type: rawType } = use(searchParams);
  const q = String(rawQ ?? "").trim();
  const typeId = String(rawType ?? "").trim();
  const [draftState, setDraftState] = useState<{ baseQ: string; value: string } | null>(null);
  const inputQuery = draftState && draftState.baseQ === q ? draftState.value : q;
  const { services, categories, loading } = useCatalog();

  const effectiveQuery = inputQuery.trim();

  const results = useMemo(
    () =>
      searchCatalog(effectiveQuery, services, categories, 50, {
        serviceTypeId: typeId,
      }),
    [effectiveQuery, services, categories, typeId],
  );

  const empty =
    !loading &&
    effectiveQuery &&
    results.services.length === 0 &&
    results.categories.length === 0;

  return (
    <div className="animate-in fade-in duration-500 bg-[#F8F6F4] py-4 md:bg-transparent md:py-10">
      <Container>
        <div className="-mx-4 mb-2 md:mx-0">
          <SectionPromoBanner section="search" />
        </div>
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF7ED] text-[#C86A37]">
            <Search className="size-5" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900 sm:text-2xl">
              {effectiveQuery ? `Results for "${effectiveQuery}"` : "Search Services"}
            </h1>
            <p className="text-xs font-semibold text-slate-500 sm:text-sm">
              AC repair, cleaning, electrician &amp; more across Gurugram, Hyderabad &amp; Aligarh.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const clean = inputQuery.trim();
            router.replace(clean ? `/search?q=${encodeURIComponent(clean)}` : "/search");
          }}
          className="relative mt-4 flex items-center"
        >
          <Search className="pointer-events-none absolute left-3.5 size-4 text-slate-400" />
          <input
            type="search"
            value={inputQuery}
            onChange={(e) => setDraftState({ baseQ: q, value: e.target.value })}
            placeholder="Type AC, fridge, washing machine, RO, geyser..."
            aria-label="Search services"
            className="h-11 w-full rounded-2xl border border-slate-200 bg-white pr-10 pl-10 text-sm font-medium text-[#0a0f1c] shadow-2xs focus:border-[#C86A37] focus:outline-none"
          />
          {inputQuery ? (
            <button
              type="button"
              onClick={() => {
                setDraftState({ baseQ: "", value: "" });
                router.replace("/search");
              }}
              aria-label="Clear search"
              className="absolute right-2.5 flex size-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </form>

        {loading ? (
          <div className="mt-10 flex justify-center">
            <div className="size-10 animate-spin rounded-full border-4 border-slate-200 border-t-[#C86A37]" />
          </div>
        ) : empty ? (
          <div className="mt-10 rounded-3xl border border-dashed border-slate-200 bg-white py-14 text-center shadow-xs">
            <p className="text-lg font-bold text-slate-900">No services found</p>
            <p className="mt-1 text-sm text-slate-500">
              Try searching for AC repair, washing machine, or plumbing.
            </p>
            <Link
              href="/services"
              className="mt-6 inline-flex rounded-xl bg-gradient-to-r from-[#C86A37] to-[#A85028] px-6 py-2.5 text-xs font-bold text-white shadow-xs transition hover:opacity-95"
            >
              Browse All Services
            </Link>
          </div>
        ) : (
          <div className="mt-8 space-y-8">
            {results.services.length > 0 ? (
              <section>
                <h2 className="mb-4 text-xs font-black uppercase tracking-wider text-slate-400">
                  Services ({results.services.length})
                </h2>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 md:grid-cols-4 lg:grid-cols-5">
                  {results.services.map((s) => (
                    <UrbanServiceCard key={s.id} service={s} widthClass="w-full" />
                  ))}
                </div>
              </section>
            ) : null}
            {results.categories.length > 0 ? (
              <section>
                <h2 className="mb-4 text-xs font-black uppercase tracking-wider text-slate-400">
                  Categories ({results.categories.length})
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {results.categories.map((c) => (
                    <Link
                      key={c.id}
                      href={getCategoryPath(c)}
                      className="flex items-center justify-between rounded-xl border border-slate-200/90 bg-white px-4 py-3 text-xs font-bold text-slate-900 transition hover:border-[#C86A37]/50 hover:shadow-xs"
                    >
                      <span>{c.name ?? c.title}</span>
                      <span className="text-xs text-[#C86A37]">&rarr;</span>
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        )}
      </Container>
    </div>
  );
}
