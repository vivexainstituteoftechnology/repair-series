"use client";

import Link from "next/link";
import { Star, Wrench } from "lucide-react";
import { AddToCartButton } from "@/components/services/add-to-cart-button";
import { RemoteImage } from "@/components/remote-image";
import type { ServiceDoc } from "@/lib/booking/types";
import { getBookPath, getServicePath } from "@/lib/catalog/slug";
import { serviceHasVariations, getServicePrice } from "@/lib/services/pricing";
import { getServiceImage, getServiceName } from "@/lib/services/helpers";
import { isEntityComingSoon } from "@/lib/catalog/coming-soon";
import { CAROUSEL_CARD_WIDTH } from "@/components/services/service-carousel";
import { useServiceModal } from "@/context/service-modal-context";

type UrbanServiceCardProps = {
  service: ServiceDoc;
  href?: string;
  badge?: string | null;
  className?: string;
  widthClass?: string;
  onClick?: (e: React.MouseEvent) => void;
};

export function UrbanServiceCard({
  service,
  href,
  badge,
  className = "",
  widthClass = CAROUSEL_CARD_WIDTH,
  onClick,
}: UrbanServiceCardProps) {
  const name = getServiceName(service);
  const img = getServiceImage(service);
  const isComingSoon = isEntityComingSoon(service);
  const targetHref =
    href || (serviceHasVariations(service) ? getServicePath(service) : getBookPath(service));

  const anyS = service as Record<string, unknown>;

  // Authentic Rating (only shown when genuine rating exists on service record)
  const ratingRaw = Number(anyS.rating || anyS.avgRating || anyS.starRating || 0);
  const rating =
    Number.isFinite(ratingRaw) && ratingRaw > 0
      ? ratingRaw.toFixed(ratingRaw % 1 === 0 ? 1 : 2)
      : null;

  // Authentic Reviews / Bookings count (only shown when > 0)
  const reviewsRaw = Number(
    anyS.reviewCount || anyS.reviewsCount || anyS.totalReviews || anyS.totalBookings || 0,
  );
  let reviewsStr: string | null = null;
  if (reviewsRaw >= 1000000) {
    reviewsStr = `${(reviewsRaw / 1000000).toFixed(1)}M`;
  } else if (reviewsRaw >= 1000) {
    reviewsStr = `${(reviewsRaw / 1000).toFixed(reviewsRaw % 1000 === 0 ? 0 : 1)}K`;
  } else if (reviewsRaw > 0) {
    reviewsStr = `${reviewsRaw}`;
  }

  // Duration: e.g. "60 MINS"
  let durationStr = "45 MINS";
  if (service.duration) {
    const rawDur = String(service.duration).trim().toUpperCase();
    if (rawDur.includes("MIN") || rawDur.includes("HR") || rawDur.includes("HOUR")) {
      durationStr = rawDur;
    } else if (!isNaN(Number(rawDur))) {
      durationStr = `${rawDur} MINS`;
    } else {
      durationStr = rawDur;
    }
  }

  // Authentic Price & optional genuine MRP (never invent fallback prices or fake MRP discounts)
  const hasVars = serviceHasVariations(service);
  const price = getServicePrice(service) ?? 0;
  const rawMrp = Number(
    anyS.originalPrice || anyS.mrp || anyS.oldPrice || anyS.compareAtPrice || 0,
  );
  const originalPrice = rawMrp > price ? rawMrp : 0;

  const { openServiceModal } = useServiceModal();

  const handleCardClick = (e: React.MouseEvent) => {
    if (onClick) {
      onClick(e);
      if (e.defaultPrevented) return;
    }
    e.preventDefault();
    openServiceModal(service);
  };

  return (
    <div
      className={`group flex flex-col transition-all duration-200 select-none ${widthClass} ${className}`}
    >
      {/* 1. Rounded Top Image Container with Overlapping Bottom-Right "Add" Button */}
      <div className="relative w-full">
        <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-slate-100 cursor-pointer shadow-xs">
          <Link href={targetHref} onClick={handleCardClick} className="block size-full">
            {img ? (
              <RemoteImage
                src={img}
                alt={name}
                fill
                sizes="(max-width: 640px) 50vw, 240px"
                componentName="UrbanServiceCard"
                className="object-cover transition-transform duration-300 group-hover:scale-105"
              />
            ) : (
              <div className="flex size-full items-center justify-center text-slate-300 bg-slate-50">
                <Wrench className="size-10" />
              </div>
            )}
          </Link>

          {/* Optional Badge / Coming Soon Pill */}
          {isComingSoon ? (
            <span className="absolute top-2.5 left-2.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
              Coming Soon
            </span>
          ) : badge ? (
            <span className="absolute top-2.5 left-2.5 rounded-full bg-[#C86A37] px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
              {badge}
            </span>
          ) : null}
        </div>

        {/* Floating "Add" Button overlapping bottom-right edge (hidden when Coming Soon) */}
        {!isComingSoon ? (
          <div className="absolute -bottom-3.5 right-1 z-10">
            <AddToCartButton service={service} variant="urbanFloating" />
          </div>
        ) : null}
      </div>

      {/* 2. Service Details */}
      <div className="pt-4 pb-1 flex flex-col flex-1">
        {/* Title */}
        <Link href={targetHref} onClick={handleCardClick} className="block cursor-pointer">
          <h3 className="font-semibold text-[15px] sm:text-base text-slate-900 line-clamp-2 leading-snug group-hover:text-black transition-colors">
            {name}
          </h3>
        </Link>

        {/* Rating (when genuine) & Duration Row */}
        <div className="mt-1 flex items-center gap-1 text-xs text-slate-600 font-medium">
          {rating ? (
            <>
              <Star className="size-3 fill-amber-400 text-amber-400 shrink-0" />
              <span className="font-bold text-slate-700">{rating}</span>
              {reviewsStr ? (
                <span className="text-slate-500 font-normal">({reviewsStr})</span>
              ) : null}
              <span className="text-slate-400 font-bold mx-0.5">·</span>
            </>
          ) : null}
          <span className="uppercase text-[11px] sm:text-xs font-semibold text-slate-600">{durationStr}</span>
        </div>

        {/* Price Row */}
        <div className="mt-1.5 flex items-baseline gap-2">
          {price > 0 ? (
            <span className="font-bold text-base sm:text-[17px] text-slate-900">
              {hasVars ? `From ₹${price.toLocaleString("en-IN")}` : `₹${price.toLocaleString("en-IN")}`}
            </span>
          ) : (
            <span className="font-bold text-sm text-[#C86A37]">View options</span>
          )}
          {originalPrice > price && price > 0 ? (
            <span className="text-xs sm:text-sm text-slate-400 line-through font-normal">
              ₹{originalPrice.toLocaleString("en-IN")}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
