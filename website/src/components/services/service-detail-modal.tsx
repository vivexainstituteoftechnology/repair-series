"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  X,
  Star,
  Clock,
  CheckCircle2,
  Check,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Wrench,
  AlertCircle,
  Loader2,
  ArrowRight,
} from "lucide-react";
import { useServiceModal } from "@/context/service-modal-context";
import { useCart } from "@/context/cart-context";
import { RemoteImage } from "@/components/remote-image";
import { AddToCartButton } from "@/components/services/add-to-cart-button";
import { ServiceReviewsSection } from "@/components/reviews/service-reviews-section";
import { ComingSoonNotice } from "@/components/coming-soon-notice";
import { isEntityComingSoon } from "@/lib/catalog/coming-soon";
import { doc, getDoc } from "firebase/firestore";
import { getDb } from "@/lib/firebase/firestore";
import { buildLineId } from "@/lib/cart/storage";
import { parseDurationMinutes } from "@/lib/booking/duration";
import { useRegisterOverlay } from "@/lib/navigation/overlay-stack";
import {
  getActiveVariations,
  getServicePrice,
  getVariationImage,
  type ServiceVariation,
} from "@/lib/services/pricing";
import { getServiceImage, getServiceName } from "@/lib/services/helpers";
import type { ServiceDoc } from "@/lib/booking/types";

function normalizeProcessStepImageUri(raw: unknown): string | null {
  if (raw == null) return null;
  const s = typeof raw === "string" ? raw.trim() : String(raw).trim();
  if (!s || s.toLowerCase() === "null" || s.toLowerCase() === "undefined") {
    return null;
  }
  try {
    if (/^\/\//.test(s)) return new URL(`https:${s}`).href;
    if (/^https?:\/\//i.test(s)) return new URL(s).href;
    if (/^data:image\//i.test(s)) return s;
  } catch {
    return null;
  }
  return null;
}

type ModalBodyProps = {
  service: ServiceDoc;
  closeServiceModal: () => void;
};

function ServiceDetailModalBody({ service, closeServiceModal }: ModalBodyProps) {
  const router = useRouter();
  const { items, ensureItem } = useCart();
  const variationsRef = useRef<HTMLDivElement>(null);
  const variationsSectionRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const bookingLockRef = useRef(false);

  const variations = useMemo(() => getActiveVariations(service), [service]);
  const hasVariations = variations.length > 0;

  // Always reset variation horizontal scroll & modal scroll position to top/start
  // when opening any service (including reopening the same service).
  useLayoutEffect(() => {
    const resetScroll = () => {
      if (variationsRef.current) {
        variationsRef.current.scrollLeft = 0;
        variationsRef.current.scrollTop = 0;
      }
      if (contentScrollRef.current) {
        contentScrollRef.current.scrollTop = 0;
      }
    };
    resetScroll();
    const raf1 = requestAnimationFrame(() => {
      resetScroll();
      const raf2 = requestAnimationFrame(resetScroll);
      return () => cancelAnimationFrame(raf2);
    });
    const timer = window.setTimeout(resetScroll, 120);
    return () => {
      cancelAnimationFrame(raf1);
      window.clearTimeout(timer);
    };
  }, [service.id, hasVariations]);

  const initialCartItem = useMemo(
    () => items.find((i) => i.serviceId === service.id && i.quantity > 0),
    // Read initial selection once on modal mount for this service.id
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [service.id],
  );

  const [selectedVariationId, setSelectedVariationId] = useState<string | null>(() => {
    if (!hasVariations) return null;
    if (initialCartItem?.variationId && variations.some((v) => v.id === initialCartItem.variationId)) {
      return initialCartItem.variationId;
    }
    return null;
  });
  const [singleSelected, setSingleSelected] = useState<boolean>(() => {
    if (hasVariations) return false;
    return Boolean(initialCartItem);
  });
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [parentCatComingSoon, setParentCatComingSoon] = useState(false);

  const serviceComingSoon = isEntityComingSoon(service);
  const parentCatId = String(service.categoryId ?? service.category_id ?? "").trim();
  const parentServiceTypeId = String(
    service.serviceTypeId ?? (service as Record<string, unknown>).service_type_id ?? "",
  ).trim();

  useEffect(() => {
    if (serviceComingSoon || (!parentCatId && !parentServiceTypeId)) return;
    const db = getDb();
    if (!db) return;
    let active = true;
    const checkParents = async () => {
      try {
        if (parentServiceTypeId) {
          const stSnap = await getDoc(doc(db, "serviceTypes", parentServiceTypeId));
          if (!active) return;
          if (
            stSnap.exists() &&
            isEntityComingSoon(stSnap.data() as { comingSoon?: unknown; status?: unknown })
          ) {
            setParentCatComingSoon(true);
            return;
          }
        }
        if (parentCatId) {
          const catSnap = await getDoc(doc(db, "categories", parentCatId));
          if (!active || !catSnap.exists()) return;
          const catData = catSnap.data() as {
            comingSoon?: unknown;
            status?: unknown;
            serviceTypeId?: unknown;
            service_type_id?: unknown;
          };
          if (isEntityComingSoon(catData)) {
            setParentCatComingSoon(true);
            return;
          }
          const catStId = String(catData.serviceTypeId ?? catData.service_type_id ?? "").trim();
          if (catStId && catStId !== parentServiceTypeId) {
            const stSnap = await getDoc(doc(db, "serviceTypes", catStId));
            if (
              active &&
              stSnap.exists() &&
              isEntityComingSoon(stSnap.data() as { comingSoon?: unknown; status?: unknown })
            ) {
              setParentCatComingSoon(true);
            }
          }
        }
      } catch {
        /* ignore */
      }
    };
    void checkParents();
    return () => {
      active = false;
    };
  }, [serviceComingSoon, parentCatId, parentServiceTypeId]);

  const isComingSoon = serviceComingSoon || parentCatComingSoon;

  // Swipe-to-dismiss states for mobile
  const [touchStartY, setTouchStartY] = useState<number | null>(null);
  const [touchDeltaY, setTouchDeltaY] = useState(0);

  const selectedVariation: ServiceVariation | null = useMemo(() => {
    if (!hasVariations || !selectedVariationId) return null;
    return variations.find((v) => v.id === selectedVariationId) ?? null;
  }, [hasVariations, selectedVariationId, variations]);

  const activeCartLine = useMemo(() => {
    if (hasVariations) {
      if (selectedVariation) {
        const lid = buildLineId(service.id, selectedVariation.id);
        return items.find((i) => i.lineId === lid && i.quantity > 0);
      }
      return items.find((i) => i.serviceId === service.id && i.quantity > 0);
    }
    return items.find((i) => i.lineId === buildLineId(service.id) && i.quantity > 0);
  }, [hasVariations, selectedVariation, service.id, items]);

  // Show compact bottom panel ONLY when user has selected a variation/service or added to cart
  const showBottomPanel = hasVariations
    ? Boolean(selectedVariation || activeCartLine)
    : Boolean(singleSelected || activeCartLine);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (sheetRef.current && sheetRef.current.scrollTop <= 5) {
      setTouchStartY(e.touches[0].clientY);
    } else {
      setTouchStartY(null);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartY === null) return;
    const diff = e.touches[0].clientY - touchStartY;
    setTouchDeltaY(diff > 0 ? diff : 0);
  };

  const handleTouchEnd = () => {
    if (touchDeltaY > 100) {
      closeServiceModal();
    }
    setTouchStartY(null);
    setTouchDeltaY(0);
  };

  const scrollVariations = (direction: "left" | "right") => {
    if (variationsRef.current) {
      const scrollAmount = 260;
      variationsRef.current.scrollBy({
        left: direction === "left" ? -scrollAmount : scrollAmount,
        behavior: "smooth",
      });
    }
  };

  const anyService = service as Record<string, unknown>;
  const name = getServiceName(service);
  const img = getServiceImage(service);

  const ratingRaw = Number(
    anyService.rating || anyService.avgRating || anyService.starRating || 4.81,
  );
  const rating =
    Number.isFinite(ratingRaw) && ratingRaw > 0
      ? ratingRaw.toFixed(ratingRaw % 1 === 0 ? 1 : 2)
      : "4.81";

  const reviewsRaw = Number(
    anyService.reviewCount ||
      anyService.reviewsCount ||
      anyService.totalReviews ||
      anyService.totalBookings ||
      1420,
  );
  let reviewsStr = "1.4K";
  if (reviewsRaw >= 1000000) {
    reviewsStr = `${(reviewsRaw / 1000000).toFixed(1)}M`;
  } else if (reviewsRaw >= 1000) {
    reviewsStr = `${(reviewsRaw / 1000).toFixed(reviewsRaw % 1000 === 0 ? 0 : 1)}K`;
  } else if (reviewsRaw > 0) {
    reviewsStr = `${reviewsRaw}`;
  }

  const effectiveDurationMins = parseDurationMinutes(
    selectedVariation?.duration ?? service.duration,
    60,
  );
  const durationStr = service?.duration || selectedVariation?.duration
    ? `${effectiveDurationMins} MINS`
    : "45 MINS";

  const startingPrice = getServicePrice(service) || 499;
  const fallbackVarForCart =
    !selectedVariation && activeCartLine?.variationId
      ? variations.find((v) => v.id === activeCartLine.variationId) ?? null
      : null;
  const effectiveVariation = selectedVariation ?? fallbackVarForCart;

  const activeUnitPrice = effectiveVariation
    ? effectiveVariation.price
    : startingPrice;
  const activeQty = activeCartLine?.quantity ?? 0;
  const activeLineTotal =
    activeQty > 1 ? activeUnitPrice * activeQty : activeUnitPrice;

  const rawServiceMrp = Number(
    anyService.originalPrice ||
      anyService.mrp ||
      anyService.oldPrice ||
      anyService.compareAtPrice ||
      0,
  );
  const activeMrp = effectiveVariation?.originalPrice
    ? Number(effectiveVariation.originalPrice)
    : rawServiceMrp > activeUnitPrice
      ? rawServiceMrp
      : Math.round(activeUnitPrice * 1.18);

  const brandImg =
    String(
      anyService.brandImage ||
        anyService.brandBanner ||
        anyService.brandSectionImage ||
        anyService.brandImageUrl ||
        "",
    ).trim() || null;

  const handleBookNow = () => {
    if (bookingLockRef.current || bookingBusy) return;
    setSelectionError(null);

    if (!service?.id) {
      setSelectionError("Service details are unavailable. Please try again.");
      return;
    }

    if (hasVariations && !effectiveVariation) {
      setSelectionError("Please select an option above to continue.");
      variationsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    bookingLockRef.current = true;
    setBookingBusy(true);
    try {
      ensureItem(
        service,
        effectiveVariation
          ? {
              id: effectiveVariation.id,
              title: effectiveVariation.title,
              price: effectiveVariation.price,
              imageUrl: effectiveVariation.imageUrl || effectiveVariation.image || undefined,
              duration: effectiveVariation.duration ?? undefined,
            }
          : undefined,
      );
      closeServiceModal();
      router.push("/cart");
    } catch (err) {
      setSelectionError(err instanceof Error ? err.message : "Could not proceed to cart.");
      bookingLockRef.current = false;
      setBookingBusy(false);
    }
  };

  return (
    <div
      ref={sheetRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{
        transform: touchDeltaY > 0 ? `translateY(${touchDeltaY}px)` : undefined,
        transition: touchDeltaY === 0 ? "transform 0.25s ease-out" : undefined,
      }}
      className="relative z-10 flex flex-col w-full max-h-[92vh] md:max-h-[88vh] md:max-w-2xl lg:max-w-3xl rounded-t-2xl md:rounded-2xl bg-white shadow-xl overflow-hidden transition-transform animate-in slide-in-from-bottom duration-300 md:animate-in md:fade-in md:zoom-in-95 motion-reduce:animate-none"
    >
      {/* Mobile Drag Handle Indicator */}
      <div className="pt-2.5 pb-1 flex justify-center md:hidden shrink-0 cursor-grab active:cursor-grabbing">
        <div className="w-12 h-1.5 rounded-full bg-slate-300" />
      </div>

      {/* Floating Close Button */}
      <button
        type="button"
        onClick={closeServiceModal}
        aria-label="Close"
        className="absolute top-3.5 right-3.5 z-20 flex size-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md shadow-md hover:bg-black/70 active:scale-95 transition"
      >
        <X className="size-5" />
      </button>

      {/* Main Scrollable Content */}
      <div
        ref={contentScrollRef}
        className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-6"
      >
        {isComingSoon ? (
          <ComingSoonNotice
            compact
            name={name}
            browseHref="/services"
            browseLabel="Browse Available Services"
            onClose={closeServiceModal}
          />
        ) : (
          <>
        {/* 1. SERVICE IMAGE */}
        <div className="relative aspect-[16/10] sm:aspect-[16/9] w-full overflow-hidden rounded-2xl bg-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-slate-100">
          {img ? (
            <RemoteImage
              src={effectiveVariation?.imageUrl || effectiveVariation?.image || img}
              alt={name}
              fill
              priority
              sizes="(max-width: 640px) 100vw, 600px"
              componentName="ServiceDetailModal"
              draggable={false}
              className="object-cover"
            />
          ) : (
            <div className="flex size-full flex-col items-center justify-center text-slate-300 bg-slate-50">
              <Wrench className="size-12 mb-2" />
              <span className="text-xs uppercase tracking-wider font-semibold text-slate-400">
                Repair Series
              </span>
            </div>
          )}
        </div>

        {/* 2. SERVICE TITLE & DYNAMIC PRICE */}
        <div className="border-b border-slate-100 pb-5">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {name}
          </h2>

          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-slate-500 font-medium">
            <div className="inline-flex items-center gap-1">
              <Star className="size-3.5 fill-slate-800 text-slate-800 shrink-0" />
              <span className="font-bold text-slate-900">{rating}</span>
              <span className="text-slate-500">({reviewsStr} reviews)</span>
            </div>
            <span className="text-slate-300 font-bold">·</span>
            <div className="inline-flex items-center gap-1 text-slate-600">
              <Clock className="size-3.5 text-slate-400 shrink-0" />
              <span className="uppercase text-xs font-semibold text-slate-600">{durationStr}</span>
            </div>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums transition-all duration-150">
                ₹{Math.round(activeUnitPrice).toLocaleString("en-IN")}
              </span>
              {activeMrp > activeUnitPrice ? (
                <span className="text-sm text-slate-400 line-through font-normal tabular-nums">
                  ₹{Math.round(activeMrp).toLocaleString("en-IN")}
                </span>
              ) : null}
              {effectiveVariation ? (
                <span className="inline-flex items-center rounded-full bg-[#FFF7ED] border border-[#C86A37]/25 px-2.5 py-0.5 text-[11px] font-bold text-[#C86A37]">
                  {effectiveVariation.title || effectiveVariation.name}
                </span>
              ) : hasVariations ? (
                <span className="text-xs text-slate-500 font-medium">
                  starting price ({variations.length} options)
                </span>
              ) : null}
            </div>

            {!hasVariations ? (
              <div className="flex items-center gap-2">
                <AddToCartButton
                  service={service}
                  variant="urbanFloating"
                  onAction={() => {
                    setSingleSelected(true);
                    setSelectionError(null);
                  }}
                />
                {!showBottomPanel ? (
                  <button
                    type="button"
                    disabled={bookingBusy}
                    onClick={handleBookNow}
                    className="inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[8px] bg-[#C86A37] hover:bg-[#A85028] px-3.5 text-xs sm:text-sm font-bold text-white shadow-xs transition active:scale-95 disabled:opacity-60"
                  >
                    {bookingBusy ? <Loader2 className="size-3.5 animate-spin" /> : null}
                    <span>{bookingBusy ? "Opening..." : "Book Now"}</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {selectionError ? (
            <p className="mt-2 text-xs font-semibold text-red-600">{selectionError}</p>
          ) : null}

          {service.description ? (
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              {service.description}
            </p>
          ) : null}
        </div>

        {/* 3. VARIATIONS */}
        {hasVariations ? (
          <div ref={variationsSectionRef} className="border-b border-slate-100 pb-6">
            <div className="flex items-center justify-between mb-3.5">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Select Option ({variations.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Tap an option to see its price and book directly
                </p>
              </div>
              {variations.length > 2 ? (
                <div className="hidden sm:flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => scrollVariations("left")}
                    aria-label="Scroll left"
                    className="flex size-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition shadow-xs active:scale-95"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollVariations("right")}
                    aria-label="Scroll right"
                    className="flex size-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition shadow-xs active:scale-95"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              ) : null}
            </div>

            <div
              key={`${service.id}-vars`}
              ref={variationsRef}
              className="flex gap-3.5 overflow-x-auto pb-2 pt-1 scrollbar-none snap-x snap-mandatory"
            >
              {variations.map((v) => {
                const varImg = getVariationImage(v);
                const varMrp = v.originalPrice;
                const showStrike = varMrp != null && Number(varMrp) > Number(v.price);
                const isSelected = effectiveVariation?.id === v.id;
                return (
                  <div
                    key={v.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedVariationId(v.id);
                      setSelectionError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedVariationId(v.id);
                        setSelectionError(null);
                      }
                    }}
                    className={[
                      "w-[210px] sm:w-[230px] shrink-0 snap-start flex flex-col justify-between rounded-2xl border p-3.5 transition-all duration-200 cursor-pointer text-left",
                      isSelected
                        ? "border-[#C86A37] bg-[#FFF8F4] ring-2 ring-[#C86A37]/20 shadow-md"
                        : "border-slate-200/90 bg-white shadow-xs hover:border-[#C86A37]/50 hover:shadow-md",
                    ].join(" ")}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {isSelected ? "Selected" : "Option"}
                        </span>
                        <span
                          className={[
                            "flex size-5 items-center justify-center rounded-full border transition-colors",
                            isSelected
                              ? "border-[#C86A37] bg-[#C86A37] text-white"
                              : "border-slate-300 bg-white",
                          ].join(" ")}
                        >
                          {isSelected ? <Check className="size-3" strokeWidth={3} /> : null}
                        </span>
                      </div>

                      {varImg ? (
                        <div className="mb-2.5 aspect-[4/3] w-full overflow-hidden rounded-xl bg-slate-100">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={varImg}
                            alt={v.title}
                            draggable={false}
                            className="size-full object-cover"
                          />
                        </div>
                      ) : null}

                      <h4 className="font-bold text-sm text-slate-900 line-clamp-2 leading-snug">
                        {v.title || v.name}
                      </h4>

                      {v.tagline ? (
                        <p className="mt-1 text-xs text-slate-500 line-clamp-2 leading-tight">
                          {v.tagline}
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-3.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-sm sm:text-base text-slate-900 tabular-nums">
                          ₹{Math.round(v.price).toLocaleString("en-IN")}
                        </span>
                        {showStrike ? (
                          <span className="ml-1.5 text-xs text-slate-400 line-through tabular-nums">
                            ₹{Math.round(Number(varMrp)).toLocaleString("en-IN")}
                          </span>
                        ) : null}
                      </div>
                      <div onClick={(e) => e.stopPropagation()}>
                        <AddToCartButton
                          service={service}
                          variationId={v.id}
                          variant="urbanFloating"
                          onAction={() => {
                            setSelectedVariationId(v.id);
                            setSelectionError(null);
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* 4. OUR PROCESS */}
        {Array.isArray(service.processSteps) && service.processSteps.length > 0 ? (
          <div className="border-b border-slate-100 pb-6">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
              <Sparkles className="size-4.5 text-[#C86A37]" />
              <span>Our Process</span>
            </h3>
            <div className="space-y-4">
              {service.processSteps.map((step, idx) => {
                const stepTitle = String(step?.title || "").trim();
                const stepDesc = String(step?.description || "").trim();
                const stepImgUri = normalizeProcessStepImageUri(
                  step?.image ?? step?.imageUrl,
                );
                if (!stepTitle && !stepDesc && !stepImgUri) return null;
                const isLast = idx === service.processSteps!.length - 1;

                return (
                  <div key={idx} className="flex items-start gap-3.5">
                    <div className="flex flex-col items-center shrink-0">
                      <span className="flex size-7 items-center justify-center rounded-full bg-[#C86A37] text-xs font-bold text-white shadow-xs">
                        {idx + 1}
                      </span>
                      {!isLast ? (
                        <span className="w-0.5 min-h-[36px] flex-1 bg-slate-200 mt-1" />
                      ) : null}
                    </div>
                    <div className="flex-1 pb-2">
                      {stepImgUri ? (
                        <div className="mb-2.5 aspect-[16/9] w-full overflow-hidden rounded-xl bg-slate-100 border border-slate-100">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={stepImgUri}
                            alt={stepTitle || `Step ${idx + 1}`}
                            draggable={false}
                            className="size-full object-cover"
                          />
                        </div>
                      ) : null}
                      {stepTitle ? (
                        <h4 className="font-semibold text-sm sm:text-base text-slate-900">
                          {stepTitle}
                        </h4>
                      ) : null}
                      {stepDesc ? (
                        <p className="mt-1 text-xs sm:text-sm text-slate-600 leading-relaxed">
                          {stepDesc}
                        </p>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* 5. KEY POINTS */}
        {Array.isArray(service.keyPoints) && service.keyPoints.length > 0 ? (
          <div className="border-b border-slate-100 pb-6">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-3.5 flex items-center gap-2">
              <CheckCircle2 className="size-4.5 text-emerald-600" />
              <span>Key Highlights</span>
            </h3>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {service.keyPoints.map((point, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2.5 rounded-xl bg-slate-50/80 p-3 border border-slate-100"
                >
                  <CheckCircle2 className="mt-0.5 size-4 text-emerald-600 shrink-0" />
                  <span className="text-xs sm:text-sm font-medium text-slate-700 leading-snug">
                    {typeof point === "string"
                      ? point
                      : (point as { title?: string; point?: string }).title ||
                        (point as { point?: string }).point}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* 6. BRAND SECTION */}
        {brandImg ? (
          <div className="border-b border-slate-100 pb-6">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-3">
              Authorized Brand Service
            </h3>
            <div className="w-full overflow-hidden rounded-2xl border border-slate-100 shadow-xs bg-slate-50">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={brandImg}
                alt={name}
                draggable={false}
                className="w-full h-auto max-h-[260px] object-cover"
              />
            </div>
          </div>
        ) : null}

        {/* 7. REVIEWS */}
        <div className="pt-2">
          <ServiceReviewsSection
            serviceId={service.id}
            serviceName={name}
            initialRating={service.rating}
            initialReviewCount={service.reviewCount}
            initialDistribution={
              service.ratingDistribution as Record<number, number> | undefined
            }
          />
        </div>
          </>
        )}
      </div>

      {/* Dynamic Bottom Action Panel — ONLY visible once user selects or adds to cart */}
      <div
        aria-hidden={isComingSoon || !showBottomPanel}
        className={`grid transition-all duration-300 ease-out motion-reduce:transition-none ${
          !isComingSoon && showBottomPanel
            ? "grid-rows-[1fr] opacity-100 translate-y-0"
            : "grid-rows-[0fr] opacity-0 translate-y-3 pointer-events-none"
        }`}
      >
        <div className="overflow-hidden">
          <div className="border-t border-slate-100 bg-white/95 backdrop-blur-md px-4 sm:px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] flex items-center justify-between gap-3 shadow-[0_-6px_24px_rgba(0,0,0,0.08)]">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[11px] font-semibold text-[#C86A37]">
                {effectiveVariation
                  ? effectiveVariation.title || effectiveVariation.name
                  : name}
                {activeQty > 0 ? ` · ${activeQty} in cart` : ""}
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-base sm:text-lg font-black text-slate-900 tabular-nums">
                  ₹{Math.round(activeLineTotal).toLocaleString("en-IN")}
                </span>
                {activeQty > 1 ? (
                  <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                    (₹{Math.round(activeUnitPrice).toLocaleString("en-IN")} × {activeQty})
                  </span>
                ) : null}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <AddToCartButton
                service={service}
                variationId={effectiveVariation?.id ?? null}
                variant="urbanFloating"
                onAction={() => {
                  if (effectiveVariation) {
                    setSelectedVariationId(effectiveVariation.id);
                  } else if (!hasVariations) {
                    setSingleSelected(true);
                  }
                  setSelectionError(null);
                }}
              />
              <button
                type="button"
                disabled={bookingBusy}
                onClick={handleBookNow}
                className="inline-flex h-9 sm:h-10 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#C86A37] to-[#A85028] px-4 text-xs sm:text-sm font-bold text-white shadow-sm transition hover:opacity-95 active:scale-95 disabled:opacity-60"
              >
                {bookingBusy ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : null}
                <span>{bookingBusy ? "Opening..." : activeQty > 0 ? "Go to Cart" : "Book Now"}</span>
                {!bookingBusy ? <ArrowRight className="size-3.5" /> : null}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ServiceDetailModal() {
  const { isOpen, service, loading, error, closeServiceModal } = useServiceModal();

  useRegisterOverlay(isOpen, closeServiceModal);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        closeServiceModal();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, closeServiceModal]);

  useEffect(() => {
    if (isOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [isOpen]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[9990] flex items-end justify-center md:items-center p-0 md:p-6 select-none sm:select-auto">
      <div
        onClick={closeServiceModal}
        className="fixed inset-0 z-[9990] bg-black/60 backdrop-blur-xs transition-opacity duration-300 animate-in fade-in motion-reduce:animate-none"
      />

      {service ? (
        <div className="relative z-[9995] flex w-full justify-center">
          <ServiceDetailModalBody
            key={service.id}
            service={service}
            closeServiceModal={closeServiceModal}
          />
        </div>
      ) : (
        <div className="relative z-[9995] flex flex-col w-full max-h-[85vh] md:max-w-lg rounded-t-2xl md:rounded-2xl bg-white shadow-xl overflow-hidden animate-in slide-in-from-bottom duration-300 md:animate-in md:fade-in md:zoom-in-95 motion-reduce:animate-none">
          <button
            type="button"
            onClick={closeServiceModal}
            aria-label="Close"
            className="absolute top-3.5 right-3.5 z-20 flex size-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md shadow-md hover:bg-black/70 active:scale-95 transition"
          >
            <X className="size-5" />
          </button>

          {loading ? (
            <div className="flex flex-col items-center justify-center p-16 text-slate-400">
              <Loader2 className="size-10 animate-spin text-[#C86A37]" />
              <p className="mt-4 text-sm font-medium text-slate-500">Loading service details...</p>
            </div>
          ) : (
            <div className="p-8 text-center">
              <AlertCircle className="mx-auto size-10 text-red-500 mb-3" />
              <h3 className="text-base font-bold text-slate-900">Couldn’t load service</h3>
              <p className="mt-1 text-sm text-slate-600">{error || "Service not found."}</p>
              <button
                type="button"
                onClick={closeServiceModal}
                className="mt-4 rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white"
              >
                Close
              </button>
            </div>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}
