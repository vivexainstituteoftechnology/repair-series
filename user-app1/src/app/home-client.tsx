"use client";

import Link from "next/link";
import { Container } from "@/components/container";
import {
  ShieldCheck,
  ArrowRight,
  MapPin,
  Star,
  Clock,
  UserCheck,
  Tag,
  Settings,
  MessageCircle,
  Wrench,
  Search,
  CheckCircle2,
  Sparkles,
  Layers,
  ChevronRight,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { isWallPanelCatalogItem } from "@/lib/catalog/wallPanel";
import { isCatalogActive, sortByDisplayOrder } from "@/lib/catalog/hierarchy";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { ServicePrice } from "@/components/services/service-price";
import {
  ApplianceRepairSection,
  CleaningEssentialsSection,
  MostBookedSection,
} from "@/components/home/service-sections";
import { DynamicHomeSections } from "@/components/home/dynamic-home-sections";
import { HeroMarketplace, type HeroMarketplaceItem } from "@/components/home/hero-marketplace";
import { FloatingCartBar } from "@/components/home/floating-cart-bar";
import { BookConsultationModal } from "@/components/wall-panel/book-consultation-modal";
import { SERVICE_CITIES } from "@/lib/seo/site";
import { getDb } from "@/lib/firebase/firestore";
import { getPublicCache, setPublicCache } from "@/lib/cache/offline-cache";
import type { ServiceDoc as FirestoreServiceDoc } from "@/lib/booking/types";
import { serviceHasVariations } from "@/lib/services/pricing";
import {
  getBookPath,
  getCategoryPath,
  getComingSoonPath,
  getServicePath,
} from "@/lib/catalog/slug";
import { splitComingSoonByCategory } from "@/lib/catalog/coming-soon";
import {
  filterHomeSectionsForPlatform,
  type HomeBannerDoc,
  type HomeSectionDoc,
} from "@/lib/home-sections/resolve";
import { MobileGlobalHeader } from "@/components/header/mobile-global-header";
import {
  SkeletonHeroMarketplace,
  SkeletonSection,
  SkeletonReviewCard,
} from "@/components/ui/skeleton";

type CategoryDoc = {
  id: string;
  name?: string;
  title?: string;
  icon?: string;
  image?: string;
  imageUrl?: string;
  homeImage?: string;
  slug?: string;
  desc?: string;
  active?: boolean;
  isActive?: boolean;
};

type ServiceDoc = FirestoreServiceDoc;

type HomeReview = {
  name: string;
  area: string;
  rating: number;
  text: string;
  reviewDate?: string;
};

export function HomePageClient() {
  const [categories, setCategories] = useState<CategoryDoc[]>([]);
  const [services, setServices] = useState<ServiceDoc[]>([]);
  const [comingSoon, setComingSoon] = useState<ServiceDoc[]>([]);
  const [homeReviews, setHomeReviews] = useState<HomeReview[]>([]);
  const [googleReviewUrl, setGoogleReviewUrl] = useState("");
  const [cmsSections, setCmsSections] = useState<HomeSectionDoc[]>([]);
  const [serviceTypes, setServiceTypes] = useState<CategoryDoc[]>([]);
  const [serviceCategories, setServiceCategories] = useState<CategoryDoc[]>([]);
  const [banners, setBanners] = useState<HomeBannerDoc[]>([]);
  const [heroMarketplaceItems, setHeroMarketplaceItems] = useState<HeroMarketplaceItem[] | undefined>(undefined);
  const [selectedTypeId, setSelectedTypeId] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dynamicFaqs, setDynamicFaqs] = useState<Array<{ q: string; a: string }>>([]);
  const [isWallPanelModalOpen, setIsWallPanelModalOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    async function hydrateFromCache(): Promise<boolean> {
      try {
        const [cCats, cSvcs, cSoon, cTypes, cIssues, cBanners, cSections, cFaqs, cGeneral, cHero] =
          await Promise.all([
            getPublicCache<CategoryDoc[]>("categories"),
            getPublicCache<ServiceDoc[]>("services"),
            getPublicCache<ServiceDoc[]>("coming_soon"),
            getPublicCache<CategoryDoc[]>("serviceTypes"),
            getPublicCache<CategoryDoc[]>("serviceCategories"),
            getPublicCache<HomeBannerDoc[]>("banners"),
            getPublicCache<HomeSectionDoc[]>("homeSections"),
            getPublicCache<Array<{ q: string; a: string }>>("faqs"),
            getPublicCache<{ googleReviewUrl?: string; homeReviews?: HomeReview[] }>("settings_general"),
            getPublicCache<HeroMarketplaceItem[]>("settings_heroMarketplace"),
          ]);
        if (cancelled) return false;
        let populated = false;
        if (cCats?.data?.length) { setCategories(cCats.data); populated = true; }
        if (cSvcs?.data?.length) { setServices(cSvcs.data); populated = true; }
        if (cSoon?.data?.length) setComingSoon(cSoon.data);
        if (cTypes?.data?.length) setServiceTypes(cTypes.data);
        if (cIssues?.data?.length) setServiceCategories(cIssues.data);
        if (cBanners?.data?.length) setBanners(cBanners.data);
        if (cSections?.data?.length) {
          setCmsSections(filterHomeSectionsForPlatform(cSections.data, "desktopWeb"));
        }
        if (cFaqs?.data?.length) setDynamicFaqs(cFaqs.data);
        if (cGeneral?.data) {
          if (cGeneral.data.googleReviewUrl) setGoogleReviewUrl(cGeneral.data.googleReviewUrl);
          if (cGeneral.data.homeReviews?.length) setHomeReviews(cGeneral.data.homeReviews);
        }
        if (cHero?.data?.length) setHeroMarketplaceItems(cHero.data);
        if (populated) setIsLoading(false);
        return populated;
      } catch {
        return false;
      }
    }

    async function fetchData() {
      const hasCached = await hydrateFromCache();
      try {
        if (!hasCached) setLoadError(null);
        const db = getDb();
        if (!db) throw new Error("Firebase is not configured");

        const [catRes, svcRes, soonRes, typeRes, issueRes, bannerRes] =
          await Promise.allSettled([
            getDocs(query(collection(db, "categories"), orderBy("name", "asc"))),
            getDocs(query(collection(db, "services"), orderBy("name", "asc"))),
            getDocs(query(collection(db, "services"), where("status", "==", "Coming Soon"))),
            getDocs(collection(db, "serviceTypes")),
            getDocs(collection(db, "serviceCategories")),
            getDocs(collection(db, "banners")),
          ]);

        if (cancelled) return;

        if (catRes.status === "fulfilled") {
          const fetchedCategories = catRes.value.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          })) as CategoryDoc[];
          const activeCats = fetchedCategories.filter(
            (cat) => cat.active !== false && cat.isActive !== false,
          );
          setCategories(activeCats);
          void setPublicCache("categories", activeCats);
        }

        if (svcRes.status === "fulfilled") {
          const activeSvcs = svcRes.value.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .filter((s) => String((s as ServiceDoc).status ?? "Active") === "Active") as ServiceDoc[];
          setServices(activeSvcs);
          void setPublicCache("services", activeSvcs);
        }

        if (soonRes.status === "fulfilled") {
          const activeSoon = soonRes.value.docs
            .map((d) => ({ id: d.id, ...d.data() }) as ServiceDoc)
            .filter((s) => String((s as { previewStatus?: string }).previewStatus ?? "Active") !== "Inactive");
          setComingSoon(activeSoon);
          void setPublicCache("coming_soon", activeSoon);
        }

        if (typeRes.status === "fulfilled") {
          const activeTypes = sortByDisplayOrder(
            typeRes.value.docs
              .map((d) => ({ id: d.id, ...d.data() }) as CategoryDoc)
              .filter((row) => isCatalogActive(row)),
          );
          setServiceTypes(activeTypes);
          void setPublicCache("serviceTypes", activeTypes);
        }

        if (issueRes.status === "fulfilled") {
          const issues = issueRes.value.docs.map((d) => ({ id: d.id, ...d.data() }) as CategoryDoc);
          setServiceCategories(issues);
          void setPublicCache("serviceCategories", issues);
        }

        if (bannerRes.status === "fulfilled") {
          const bannerRows = bannerRes.value.docs.map((d) => ({ id: d.id, ...d.data() }) as HomeBannerDoc);
          setBanners(bannerRows);
          void setPublicCache("banners", bannerRows);
        }
      } catch (error) {
        if (!cancelled && !hasCached) {
          setLoadError(
            error instanceof Error ? error.message : "Could not load services. Please refresh the page.",
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    fetchData();

    // Safety timeout: ensure skeleton loader is never permanently stuck on mobile
    const timeoutTimer = setTimeout(() => {
      if (!cancelled) {
        setIsLoading(false);
      }
    }, 5000);

    return () => {
      cancelled = true;
      clearTimeout(timeoutTimer);
    };
  }, []);

  useEffect(() => {
    const db = getDb();
    if (!db) return;
    const unsub = onSnapshot(doc(db, "settings", "general"), (snap) => {
      const data = snap.exists() ? snap.data() : {};
      const url = String(data.googleReviewUrl ?? "").trim();
      setGoogleReviewUrl(url);
      const rows = Array.isArray(data.homeReviews) ? data.homeReviews : [];
      const parsed = rows
        .filter((r) => r && typeof r === "object")
        .map((r) => ({
          name: String(r.name ?? "").trim(),
          area: String(r.area ?? "").trim(),
          rating: Math.min(5, Math.max(1, Number(r.rating) || 5)),
          text: String(r.text ?? r.review ?? "").trim(),
          reviewDate: String(r.reviewDate ?? r.date ?? "").trim(),
        }))
        .filter((r) => r.name && r.text);
      if (parsed.length) setHomeReviews(parsed);
      void setPublicCache("settings_general", { googleReviewUrl: url, homeReviews: parsed });
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const db = getDb();
    if (!db) return;
    const unsub = onSnapshot(collection(db, "faqs"), (snap) => {
      if (!snap.empty) {
        const rows = snap.docs
          .map((d) => d.data())
          .filter((d) => d.active !== false && (d.question || d.q) && (d.answer || d.a))
          .map((d) => ({
            q: String(d.question || d.q || "").trim(),
            a: String(d.answer || d.a || "").trim(),
          }));
        if (rows.length > 0) {
          setDynamicFaqs(rows);
          void setPublicCache("faqs", rows);
        }
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const db = getDb();
    if (!db) return;

    // Fast initial fetch
    getDocs(collection(db, "homeSections"))
      .then((snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as HomeSectionDoc);
        if (rows.length > 0) {
          setCmsSections(filterHomeSectionsForPlatform(rows, "desktopWeb"));
          void setPublicCache("homeSections", rows);
        }
      })
      .catch(() => {});

    const unsub = onSnapshot(collection(db, "homeSections"), (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as HomeSectionDoc);
      setCmsSections(filterHomeSectionsForPlatform(rows, "desktopWeb"));
      void setPublicCache("homeSections", rows);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const db = getDb();
    if (!db) return;

    // Fast initial fetch
    getDoc(doc(db, "settings", "heroMarketplace"))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (Array.isArray(data?.items)) {
            setHeroMarketplaceItems(data.items as HeroMarketplaceItem[]);
          }
        }
      })
      .catch(() => {});

    const unsub = onSnapshot(doc(db, "settings", "heroMarketplace"), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (Array.isArray(data?.items)) {
          setHeroMarketplaceItems(data.items as HeroMarketplaceItem[]);
        }
      }
    });
    return () => unsub();
  }, []);

  const features = [
    {
      title: "60-90 Min Doorstep Arrival",
      desc: "Fast dispatch of verified experts across Gurugram, Hyderabad & Aligarh.",
      icon: Clock,
    },
    {
      title: "Vetted & Background-Verified",
      desc: "Police-verified, skill-tested professionals for your family's safety.",
      icon: UserCheck,
    },
    {
      title: "Upfront & Fixed Pricing",
      desc: "No hidden charges or surprise invoices. Pay only for what you approve.",
      icon: Tag,
    },
    {
      title: "30-Day Service Warranty",
      desc: "Unconditional 30-day service revisit warranty and genuine OEM spare parts.",
      icon: Settings,
    },
  ];

  const coverageAreas = [
    "DLF Phase 1-5", "Sushant Lok", "Golf Course Road", "Sohna Road",
    "Cyber City", "MG Road", "Palam Vihar", "New Gurugram",
    "Gachibowli", "Madhapur", "Banjara Hills", "Aligarh City",
  ];

  const cityLabel = SERVICE_CITIES.join(", ");

  const brands = [
    "LG", "SAMSUNG", "Whirlpool", "Bosch", "IFB", "Haier", "Godrej",
    "Panasonic", "Elica", "Faber", "Glen", "Moda", "Sunflame"
  ];

  const faqs = [
    {
      q: "What are your visiting charges?",
      a: "Our standard visiting and inspection charge is ₹199. This fee is completely waived off if you proceed with the repair service with us.",
    },
    {
      q: "Do you provide a warranty on repairs?",
      a: "Yes, we offer a strict 30-day service warranty on our repairs and up to 90 days of warranty on specific spare parts replaced by our technicians.",
    },
    {
      q: "How long does a repair usually take?",
      a: "Most standard repairs are completed within 1 to 2 hours right at your doorstep. For severe issues requiring specific parts, it may take 24-48 hours.",
    },
    {
      q: "What payment methods do you accept?",
      a: "We accept Cash, UPI (Google Pay, PhonePe, Paytm), and major Credit/Debit cards after the service is successfully completed.",
    },
  ];

  const { main: comingSoonMain, commercial: comingSoonCommercial } = useMemo(
    () => splitComingSoonByCategory(comingSoon),
    [comingSoon],
  );

  const useCms = cmsSections.length > 0;

  const [selectedServiceTypeForModal, setSelectedServiceTypeForModal] =
    useState<CategoryDoc | null>(null);

  const modalCategories = useMemo(() => {
    if (!selectedServiceTypeForModal) return [];
    const typeId = selectedServiceTypeForModal.id;
    const directMatches = categories.filter(
      (c) => (c as Record<string, unknown>).serviceTypeId === typeId,
    );
    if (directMatches.length > 0) return directMatches;
    return categories;
  }, [selectedServiceTypeForModal, categories]);

  return (
    <div className="relative min-h-screen bg-[#F8FAFC] text-slate-900 antialiased font-sans">
      {/* Mobile-Only Header Bar with 2 Rows: Location + Cart, Search. Transparent on top, solid #C45508 on scroll */}
      <MobileGlobalHeader />

      {loadError ? (
        <div className="border-b border-rose-200 bg-rose-50 px-4 py-2.5 text-center text-xs font-semibold text-rose-800">
          {loadError}{" "}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="font-bold underline ml-1"
          >
            Retry
          </button>
        </div>
      ) : null}

      <main className="pb-16 sm:pb-24">
        <Container>
          {/* SECTION 1: Urban Company Signature Split Hero Card */}
          {isLoading ? (
            <SkeletonHeroMarketplace />
          ) : (
            <HeroMarketplace
              categories={categories}
              services={services}
              serviceTypes={serviceTypes}
              serviceCategories={serviceCategories}
              banners={banners}
              customItems={heroMarketplaceItems}
              onSelectServiceType={(id) => {
                const type = serviceTypes.find((t) => t.id === id);
                if (type) {
                  if (isWallPanelCatalogItem(type)) {
                    router.push("/wall-panel");
                    return;
                  }
                  setSelectedServiceTypeForModal(type);
                }
              }}
            />
          )}

          {/* SECTION 2: Dynamic Home Sections (Single Unified Marketplace Homepage) */}
          {isLoading ? (
            <div className="space-y-8 my-6">
              <SkeletonSection title="Most Booked Services" cardCount={4} />
              <SkeletonSection title="Appliance Repair & Service" cardCount={4} />
            </div>
          ) : useCms ? (
            <DynamicHomeSections
              variant="desktop"
              platform="desktopWeb"
              sections={cmsSections}
              categories={categories}
              services={services}
              comingSoon={comingSoon}
              extraCatalog={{ serviceTypes, serviceCategories }}
              selectedServiceTypeId=""
              selectedServiceTypeName="All Services"
              banners={banners}
              onSelectServiceType={(id) => {
                const type = serviceTypes.find((t) => t.id === id);
                if (type) {
                  if (isWallPanelCatalogItem(type)) {
                    router.push("/wall-panel");
                    return;
                  }
                  setSelectedServiceTypeForModal(type);
                }
              }}
            />
          ) : (
            <div className="space-y-6">
              <MostBookedSection services={services} />
              <ApplianceRepairSection services={services} />
              <CleaningEssentialsSection services={services} />
            </div>
          )}

          {/* Service Type Associated Categories Modal (Requirement 5) */}
          {selectedServiceTypeForModal ? (
            <div className="fixed inset-0 z-999 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-xs animate-in fade-in duration-200">
              <div className="w-full max-w-lg overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">
                      {selectedServiceTypeForModal.title || selectedServiceTypeForModal.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Select a category to view available doorstep services
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedServiceTypeForModal(null)}
                    className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
                  >
                    <X className="size-5" />
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-[60vh] overflow-y-auto p-1">
                  {modalCategories.map((cat) => (
                    <Link
                      key={cat.id}
                      href={`/categories/${cat.id}`}
                      onClick={() => setSelectedServiceTypeForModal(null)}
                      className="flex flex-col items-center text-center p-2.5 rounded-2xl border border-slate-200/80 hover:border-[#C45508]/40 hover:bg-[#FFF7ED]/30 transition group"
                    >
                      <div className="size-14 rounded-xl overflow-hidden bg-slate-50 border border-slate-100 flex items-center justify-center mb-1.5 group-hover:scale-105 transition-transform">
                        {cat.homeImage || cat.imageUrl || cat.image || cat.icon ? (
                          <img
                            src={cat.homeImage || cat.imageUrl || cat.image || cat.icon}
                            alt=""
                            className="size-full object-cover"
                          />
                        ) : (
                          <Wrench className="size-6 text-slate-300" />
                        )}
                      </div>
                      <span className="text-[11px] sm:text-xs font-bold text-slate-800 line-clamp-2 leading-tight">
                        {cat.name || cat.title}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {/* SECTION 4: Wall Panels Exclusive Studio Feature Banner */}
          <section className="my-10 rounded-3xl overflow-hidden border border-slate-200/90 bg-gradient-to-r from-[#240308] via-[#540D17] to-[#7E1926] p-8 sm:p-14 min-h-[360px] sm:min-h-[400px] flex flex-col justify-center text-white shadow-xl relative">
            <div className="absolute right-0 top-0 w-1/2 h-full opacity-20 pointer-events-none">
              <img
                src="https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=800&auto=format&fit=crop&q=80"
                alt=""
                className="size-full object-cover"
              />
            </div>
            <div className="relative z-10 max-w-xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-[#FDBA74] backdrop-blur-md mb-3 border border-white/15">
                <Sparkles className="size-3.5 text-[#FB923C]" />
                <span>RepairSeries Studio · Designer Wall Panels</span>
              </div>
              <h2 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight">
                Transform your home with luxury wall panels & louvers
              </h2>
              <p className="mt-2.5 text-xs sm:text-sm text-slate-200 leading-relaxed font-medium">
                Charcoal louvers, fluted acoustic panels, and custom TV unit paneling. Book a free doorstep design consultation with actual material swatches.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  href="/wall-panel"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs sm:text-sm font-extrabold text-[#7E1926] hover:bg-slate-100 transition-transform active:scale-95 shadow-md"
                >
                  <span>Explore 50+ Wall Designs</span>
                  <ArrowRight className="size-4" />
                </Link>
                <button
                  type="button"
                  onClick={() => setIsWallPanelModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-white/10 border border-white/20 px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-white/20 transition-colors cursor-pointer"
                >
                  <span>Book Consultation – ₹49</span>
                </button>
              </div>
            </div>
          </section>

          {/* SECTION 5: Why Choose RepairSeries ("The RepairSeries Promise") */}
          <section className="py-12 border-t border-slate-200/80">
            <div className="text-center max-w-2xl mx-auto mb-10">
              <span className="rounded-full bg-[#FFF7ED] text-[#C86A37] border border-[#FED7AA] px-3 py-1 text-xs font-black uppercase tracking-wider">
                The RepairSeries Standard
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-3">
                Why households trust RepairSeries over local mechanics
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 font-semibold mt-1.5">
                Professionalism, standardized pricing, and guaranteed accountability on every job.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {features.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_4px_16px_rgba(0,0,0,0.02)] hover:border-slate-300 hover:shadow-md transition-all duration-200"
                >
                  <div className="flex size-11 items-center justify-center rounded-xl bg-[#FFF7ED] text-[#C86A37] border border-[#FED7AA] mb-3.5">
                    <item.icon className="size-5.5" />
                  </div>
                  <h3 className="font-extrabold text-sm text-slate-900">{item.title}</h3>
                  <p className="mt-1 text-xs text-slate-500 font-semibold leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* SECTION 6: Customer Reviews */}
          {isLoading ? (
            <section className="py-12 border-t border-slate-200/80">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                <div className="space-y-2">
                  <div className="h-4 w-36 bg-slate-200/80 animate-shimmer rounded-md" />
                  <div className="h-8 w-64 bg-slate-200/80 animate-shimmer rounded-md" />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <SkeletonReviewCard key={i} />
                ))}
              </div>
            </section>
          ) : homeReviews.length > 0 || googleReviewUrl ? (
            <section className="py-12 border-t border-slate-200/80">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                <div>
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#C86A37]">
                    Verified Customer Reviews
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
                    Loved by thousands of homes in {cityLabel}
                  </h2>
                </div>
                {googleReviewUrl ? (
                  <a
                    href={googleReviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C86A37] hover:underline shrink-0"
                  >
                    <span>Read on Google Maps</span>
                    <ArrowRight className="size-3.5" />
                  </a>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                {homeReviews.slice(0, 6).map((review, i) => (
                  <div
                    key={i}
                    className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_4px_16px_rgba(0,0,0,0.02)] flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-1 mb-2.5">
                        {Array.from({ length: review.rating }).map((_, starIdx) => (
                          <Star key={starIdx} className="size-4 fill-amber-400 text-amber-400" />
                        ))}
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-slate-700 leading-relaxed italic">
                        &ldquo;{review.text}&rdquo;
                      </p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                      <span className="font-extrabold text-xs text-slate-900">{review.name}</span>
                      <span className="text-[11px] font-semibold text-slate-400">
                        {[review.area, review.reviewDate].filter(Boolean).join(" · ")}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* SECTION 7: Coverage & Cities */}
          <section className="my-10 rounded-3xl bg-slate-900 p-8 sm:p-12 text-center text-white relative overflow-hidden">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(200,106,55,0.15)_0%,transparent_70%)] pointer-events-none" />
            <div className="relative z-10 max-w-2xl mx-auto">
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white/80 border border-white/15">
                Multi-City Operations
              </span>
              <h2 className="text-2xl sm:text-3xl font-black mt-3">
                Doorstep service guaranteed across Gurugram, Hyderabad & Aligarh
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-slate-400 font-semibold">
                Average technician arrival time: <strong className="text-white">60-90 minutes</strong>
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {coverageAreas.map((area) => (
                  <span
                    key={area}
                    className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300"
                  >
                    {area}
                  </span>
                ))}
              </div>
            </div>
          </section>

          {/* SECTION 8: FAQs Accordion */}
          <section className="py-10 border-t border-slate-200/80">
            <div className="text-center max-w-xl mx-auto mb-8">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                Frequently Asked Questions
              </h2>
              <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-1">
                Everything you need to know about our repair and maintenance services
              </p>
            </div>

            <div className="max-w-2xl mx-auto space-y-3">
              {(dynamicFaqs.length > 0 ? dynamicFaqs : faqs).map((faq, idx) => (
                <details
                  key={idx}
                  className="group rounded-2xl border border-slate-200/80 bg-white p-4 transition-all [&_summary::-webkit-details-marker]:hidden"
                >
                  <summary className="flex cursor-pointer items-center justify-between font-extrabold text-sm text-slate-900 group-open:text-[#C86A37]">
                    <span>{faq.q}</span>
                    <span className="transition-transform duration-200 group-open:rotate-180 text-slate-400">
                      ▼
                    </span>
                  </summary>
                  <p className="mt-3 text-xs sm:text-sm font-semibold text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
                    {faq.a}
                  </p>
                </details>
              ))}
            </div>
          </section>
        </Container>
      </main>

      {/* Wall Panels Consultation Modal */}
      <BookConsultationModal
        isOpen={isWallPanelModalOpen}
        onClose={() => setIsWallPanelModalOpen(false)}
      />

      {/* Urban Company Signature Floating Cart Bar */}
      <FloatingCartBar />
    </div>
  );
}
