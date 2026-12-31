"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, onSnapshot, orderBy, query } from "firebase/firestore";
import { Sparkles } from "lucide-react";
import { Container } from "@/components/container";
import { DynamicHomeSections } from "@/components/home/dynamic-home-sections";
import { SkeletonSection } from "@/components/ui/skeleton";
import { UrbanServiceCard } from "@/components/services/urban-service-card";
import {
  ServiceCarousel,
  CAROUSEL_CARD_WIDTH,
} from "@/components/services/service-carousel";
import { getDb } from "@/lib/firebase/firestore";
import { getPublicCache, setPublicCache } from "@/lib/cache/offline-cache";
import { getServicePath } from "@/lib/catalog/slug";
import {
  filterHomeSectionsForPlatform,
  isCleaningService,
  type HomeBannerDoc,
  type HomeSectionDoc,
} from "@/lib/home-sections/resolve";

type DocRow = Record<string, unknown> & { id: string };

export function CleaningPageClient() {
  const [sections, setSections] = useState<HomeSectionDoc[]>([]);
  const [categories, setCategories] = useState<DocRow[]>([]);
  const [services, setServices] = useState<DocRow[]>([]);
  const [serviceTypes, setServiceTypes] = useState<DocRow[]>([]);
  const [serviceCategories, setServiceCategories] = useState<DocRow[]>([]);
  const [banners, setBanners] = useState<HomeBannerDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      queueMicrotask(() => setIsDesktop(false));
      return;
    }
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    let active = true;
    const db = getDb();
    if (!db) {
      queueMicrotask(() => setLoading(false));
      return;
    }

    // Hydrate from offline cache immediately to prevent layout shift
    void Promise.all([
      getPublicCache<HomeSectionDoc[]>("homeSections"),
      getPublicCache<DocRow[]>("categories"),
      getPublicCache<DocRow[]>("services"),
      getPublicCache<DocRow[]>("serviceTypes"),
      getPublicCache<DocRow[]>("serviceCategories"),
      getPublicCache<HomeBannerDoc[]>("banners"),
    ]).then(([sec, cat, svc, st, sc, ban]) => {
      if (!active) return;
      if (sec?.data) setSections(sec.data);
      if (cat?.data) setCategories(cat.data);
      if (svc?.data) setServices(svc.data);
      if (st?.data) setServiceTypes(st.data);
      if (sc?.data) setServiceCategories(sc.data);
      if (ban?.data) setBanners(ban.data);
      if (sec?.data || svc?.data) setLoading(false);
    });

    const unsubSections = onSnapshot(
      collection(db, "homeSections"),
      (snap) => {
        if (!active) return;
        const rows = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Record<string, unknown>),
        })) as HomeSectionDoc[];
        setSections(rows);
        void setPublicCache("homeSections", rows);
        setLoading(false);
      },
      () => {
        if (active) setLoading(false);
      },
    );

    const loadCatalog = (done?: () => void) =>
      Promise.all([
        getDocs(collection(db, "categories")),
        getDocs(query(collection(db, "services"), orderBy("name", "asc"))),
        getDocs(collection(db, "serviceTypes")),
        getDocs(collection(db, "serviceCategories")),
        getDocs(collection(db, "banners")),
      ])
        .then(([catSnap, svcSnap, stSnap, scSnap, banSnap]) => {
          if (!active) return;
          const catRows = catSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
          const svcRows = svcSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
          const stRows = stSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
          const scRows = scSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
          const banRows = banSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Record<string, unknown>),
          })) as HomeBannerDoc[];

          setCategories(catRows);
          setServices(svcRows);
          setServiceTypes(stRows);
          setServiceCategories(scRows);
          setBanners(banRows);

          void setPublicCache("categories", catRows);
          void setPublicCache("services", svcRows);
          void setPublicCache("serviceTypes", stRows);
          void setPublicCache("serviceCategories", scRows);
          void setPublicCache("banners", banRows);
          setLoading(false);
        })
        .catch(() => {
          if (active) setLoading(false);
        })
        .finally(() => {
          done?.();
        });

    void loadCatalog();

    const handlePullRefresh = (ev: Event) => {
      const done = (ev as CustomEvent<{ done?: () => void }>).detail?.done;
      void loadCatalog(done);
    };
    window.addEventListener("rs:pull-refresh", handlePullRefresh);

    return () => {
      active = false;
      window.removeEventListener("rs:pull-refresh", handlePullRefresh);
      unsubSections();
    };
  }, []);

  const cleaningServices = useMemo(
    () =>
      services.filter((svc) =>
        isCleaningService(svc, categories, serviceTypes, serviceCategories),
      ),
    [services, categories, serviceTypes, serviceCategories],
  );

  const hasConfiguredMobile = useMemo(
    () => filterHomeSectionsForPlatform(sections, "mobileWeb", "cleaning").length > 0,
    [sections],
  );
  const hasConfiguredDesktop = useMemo(
    () => filterHomeSectionsForPlatform(sections, "desktopWeb", "cleaning").length > 0,
    [sections],
  );

  return (
    <div className="min-h-screen bg-[#fafafa] pb-16">
      <Container className="py-4 sm:py-8">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-2xl bg-[#FFF3EB] text-[#C86A37]">
            <Sparkles className="size-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              Cleaning Services
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Deep cleaning, chimney care, kitchen &amp; home sanitization
            </p>
          </div>
        </div>

        {loading ? (
          <div className="space-y-6">
            <div className="h-44 sm:h-64 w-full animate-pulse rounded-2xl bg-slate-200/70" />
            <SkeletonSection title="Popular Cleaning Services" cardCount={4} />
            <SkeletonSection title="Deep Cleaning" cardCount={4} />
          </div>
        ) : (
          <>
            {/* Mount ONLY the active breakpoint CMS tree so banners/sections never double-download */}
            {isDesktop === false && hasConfiguredMobile ? (
              <div className="space-y-6">
                <DynamicHomeSections
                  variant="mobile"
                  platform="mobileWeb"
                  pageKey="cleaning"
                  sections={sections}
                  categories={categories}
                  services={cleaningServices}
                  comingSoon={[]}
                  extraCatalog={{ serviceTypes, serviceCategories }}
                  banners={banners}
                />
              </div>
            ) : null}

            {isDesktop === true && hasConfiguredDesktop ? (
              <div className="space-y-8">
                <DynamicHomeSections
                  variant="desktop"
                  platform="desktopWeb"
                  pageKey="cleaning"
                  sections={sections}
                  categories={categories}
                  services={cleaningServices}
                  comingSoon={[]}
                  extraCatalog={{ serviceTypes, serviceCategories }}
                  banners={banners}
                />
              </div>
            ) : null}

            {/* Fallback active cleaning services slider when Admin sections are not configured yet */}
            {((!hasConfiguredMobile && !hasConfiguredDesktop) ||
              (!hasConfiguredMobile && cleaningServices.length > 0)) ? (
              <div className={!hasConfiguredDesktop ? "" : "md:hidden"}>
                {cleaningServices.length > 0 ? (
                  <section className="mt-4">
                    <h2 className="mb-3 text-base sm:text-xl font-bold text-slate-900">
                      Available Cleaning Services
                    </h2>
                    <ServiceCarousel>
                      {cleaningServices.map((svc) => (
                        <UrbanServiceCard
                          key={svc.id}
                          service={svc}
                          href={getServicePath(svc)}
                          widthClass={CAROUSEL_CARD_WIDTH}
                        />
                      ))}
                    </ServiceCarousel>
                  </section>
                ) : (
                  <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
                    <Sparkles className="mx-auto size-8 text-[#C86A37]" />
                    <h2 className="mt-3 text-base font-bold text-slate-900">
                      Cleaning sections coming soon
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Configure banner slideshows and cleaning service sliders from Admin Panel → Home Screen Builder → Cleaning Page.
                    </p>
                  </div>
                )}
              </div>
            ) : null}
          </>
        )}
      </Container>
    </div>
  );
}
