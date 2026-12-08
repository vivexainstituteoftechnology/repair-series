"use client";

import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Search, X } from "lucide-react";
import { UrbanServiceCard } from "@/components/services/urban-service-card";
import { SkeletonServiceCard } from "@/components/ui/skeleton";
import { isComingSoonService } from "@/lib/catalog/slug";
import { getDb } from "@/lib/firebase/firestore";
import { getPublicCache, setPublicCache } from "@/lib/cache/offline-cache";
import type { ServiceDoc } from "@/lib/booking/types";

function serviceDisplayTitle(s: ServiceDoc): string {
  return String(s.name ?? s.title ?? "").trim();
}

function serviceCategoryLabel(s: ServiceDoc): string {
  return String(s.categoryName ?? s.serviceCategoryName ?? "").trim();
}

export function ServicesGrid() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [services, setServices] = useState<ServiceDoc[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(searchInput.trim().toLowerCase());
    }, 150);
    return () => clearTimeout(t);
  }, [searchInput]);

  const servicesCol = useMemo(() => {
    const db = getDb();
    return db ? collection(db, "services") : null;
  }, []);

  useEffect(() => {
    let mounted = true;

    const run = async () => {
      let hasCached = false;
      try {
        const cached = await getPublicCache<ServiceDoc[]>("services");
        if (mounted && cached?.data?.length) {
          setServices(cached.data);
          setLoading(false);
          hasCached = true;
        }
      } catch {}

      if (mounted && !hasCached) {
        setLoading(true);
        setError(null);
      }

      try {
        if (!servicesCol) {
          throw new Error(
            "Firebase is not configured. Create `.env.local` with NEXT_PUBLIC_FIREBASE_* values.",
          );
        }
        const q = query(servicesCol, orderBy("name", "asc"));
        const snap = await getDocs(q);
        const rows: ServiceDoc[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Record<string, unknown>),
        }));

        if (!mounted) return;
        setServices(rows);
        void setPublicCache("services", rows);
      } catch (e) {
        if (!mounted || hasCached) return;
        setError(
          e instanceof Error ? e.message : "Failed to load services from Firestore",
        );
      } finally {
        if (!mounted) return;
        setLoading(false);
      }
    };

    void run();
    return () => {
      mounted = false;
    };
  }, [servicesCol]);

  const activeServices = useMemo(() => {
    return services.filter(
      (s) => String(s.status ?? "").trim().toLowerCase() !== "inactive",
    );
  }, [services]);

  const categoriesList = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const s of activeServices) {
      const cat = serviceCategoryLabel(s);
      if (cat && !seen.has(cat.toLowerCase())) {
        seen.add(cat.toLowerCase());
        out.push(cat);
      }
    }
    return out.sort((a, b) => a.localeCompare(b));
  }, [activeServices]);

  const filtered = useMemo(() => {
    const tokens = debouncedQuery.split(/\s+/).filter(Boolean);
    return activeServices.filter((s) => {
      if (
        selectedCategory !== "all" &&
        serviceCategoryLabel(s).toLowerCase() !== selectedCategory.toLowerCase()
      ) {
        return false;
      }
      if (!tokens.length) return true;
      const haystack = [
        serviceDisplayTitle(s),
        serviceCategoryLabel(s),
        String(s.serviceTypeName ?? ""),
        String(s.description ?? ""),
        ...(Array.isArray(s.variations)
          ? s.variations.map((v) => `${v.title ?? ""} ${v.name ?? ""}`)
          : []),
      ]
        .join(" ")
        .toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [activeServices, debouncedQuery, selectedCategory]);

  if (error) {
    return (
      <div className="mt-8 flex items-start gap-4 rounded-2xl border border-red-100 bg-red-50 p-6 text-red-900 shadow-sm">
        <AlertCircle className="mt-0.5 size-6 shrink-0 text-red-500" />
        <div>
          <h3 className="text-base font-bold">Couldn’t load services</h3>
          <p className="mt-1 text-sm leading-relaxed text-red-700/90">{error}</p>
          <p className="mt-3 text-xs font-medium text-red-600/70">
            Ensure Firebase web config exists in `.env.local` and Firestore rules allow reading `services`.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 md:grid-cols-4 lg:grid-cols-5">
        {Array.from({ length: 10 }).map((_, idx) => (
          <SkeletonServiceCard key={idx} />
        ))}
      </div>
    );
  }

  if (activeServices.length === 0) {
    return (
      <div className="mt-8 flex flex-col items-center justify-center rounded-[20px] border border-dashed border-gray-200 bg-gray-50 py-16 text-center">
        <h3 className="text-lg font-bold text-[#0a0f1c]">No Services Found</h3>
        <p className="mt-1 text-sm text-[#64748b]">Check back later for newly added services.</p>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-5">
      {/* Fast Search & Category Filter Controls */}
      <div className="space-y-3">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3.5 size-4 text-slate-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search AC, washing machine, fridge, RO, chimney..."
            aria-label="Filter services"
            className="h-11 w-full rounded-2xl border border-slate-200 bg-white pr-10 pl-10 text-sm font-medium text-[#0a0f1c] shadow-2xs transition focus:border-[#C86A37] focus:outline-none"
          />
          {searchInput ? (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setDebouncedQuery("");
              }}
              aria-label="Clear service search"
              className="absolute right-2.5 flex size-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </div>

        {categoriesList.length > 1 ? (
          <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={[
                "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition",
                selectedCategory === "all"
                  ? "border-[#C86A37] bg-[#C86A37] text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:border-[#C86A37]/40",
              ].join(" ")}
            >
              All ({activeServices.length})
            </button>
            {categoriesList.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={[
                  "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition",
                  selectedCategory === cat
                    ? "border-[#C86A37] bg-[#C86A37] text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-[#C86A37]/40",
                ].join(" ")}
              >
                {cat}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {(debouncedQuery || selectedCategory !== "all") ? (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing <strong className="text-slate-900">{filtered.length}</strong> of{" "}
            {activeServices.length} services
          </span>
          <button
            type="button"
            onClick={() => {
              setSearchInput("");
              setDebouncedQuery("");
              setSelectedCategory("all");
            }}
            className="font-bold text-[#C86A37] hover:underline"
          >
            Reset filters
          </button>
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[20px] border border-dashed border-gray-200 bg-gray-50 py-12 text-center">
          <h3 className="text-base font-bold text-[#0a0f1c]">
            No matching services found
          </h3>
          <p className="mt-1 text-xs text-[#64748b] sm:text-sm">
            Try a different keyword like AC service, RO filter, or chimney cleaning.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchInput("");
              setDebouncedQuery("");
              setSelectedCategory("all");
            }}
            className="mt-4 rounded-full bg-[#C86A37] px-5 py-2 text-xs font-bold text-white"
          >
            Show All Services
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 md:grid-cols-4 lg:grid-cols-5">
          {filtered.map((s) => (
            <UrbanServiceCard
              key={s.id}
              service={s}
              badge={isComingSoonService(s) ? "Coming Soon" : null}
              widthClass="w-full"
            />
          ))}
        </div>
      )}
    </div>
  );
}
