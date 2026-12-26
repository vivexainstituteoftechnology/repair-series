"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Container } from "@/components/container";
import {
  normalizeBanners,
  subscribeAllBanners,
  type BannerDoc,
  type NormalizedBanner,
} from "@/lib/banners/store";
import { DynamicBannerSlide } from "@/components/banners/dynamic-banner-slide";
import { RemoteImage } from "@/components/remote-image";

function MobileBannerCard({ banner }: { banner: NormalizedBanner }) {
  const hasDynamicContent = Boolean(banner.title || banner.tagline || banner.buttonText || banner.overlay);
  return (
    <div
      className="relative min-h-[240px] h-auto w-full max-w-full min-w-0 box-border shrink-0 snap-center overflow-hidden rounded-[20px] bg-[#E7E5E4] shadow-[0_12px_28px_rgba(8,15,28,0.12)] transition active:scale-[0.985]"
      aria-label="Promotional banner"
    >
      {hasDynamicContent ? (
        <DynamicBannerSlide banner={banner} deviceMode="mobile" className="size-full" />
      ) : (
        <Link href={banner.href} className="block size-full min-h-[240px]">
          <RemoteImage
            src={banner.image}
            alt={banner.title || banner.tagline || "Repair Series service offer"}
            fill
            sizes="(max-width: 768px) 100vw, 380px"
            componentName="PromoBannerMobile"
            className="object-cover"
          />
        </Link>
      )}
    </div>
  );
}

function DesktopBannerCard({ banner }: { banner: NormalizedBanner }) {
  const hasDynamicContent = Boolean(banner.title || banner.tagline || banner.buttonText || banner.overlay);
  return (
    <div
      className="relative block min-h-[420px] w-full shrink-0 overflow-hidden rounded-[28px] border border-black/5 bg-[#E7E5E4] shadow-[0_20px_50px_rgba(0,0,0,0.1)]"
      aria-label="Promotional banner"
    >
      {hasDynamicContent ? (
        <DynamicBannerSlide banner={banner} deviceMode="desktop" className="size-full" />
      ) : (
        <Link href={banner.href || "/services"} className="block size-full min-h-[420px]">
          <RemoteImage
            src={banner.image}
            alt={banner.title || banner.tagline || "Repair Series promotional service banner"}
            fill
            sizes="100vw"
            componentName="PromoBannerDesktop"
            className="object-cover"
          />
        </Link>
      )}
    </div>
  );
}

type PromoBannerSectionProps = {
  section?: string | string[];
  mobileOnly?: boolean;
  className?: string;
};

export function PromoBannerSection({
  section = ["home", "offers"],
  mobileOnly = false,
  className = "",
}: PromoBannerSectionProps) {
  const [rows, setRows] = useState<BannerDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  const sectionKey = Array.isArray(section)
    ? section.filter(Boolean).join("|")
    : String(section ?? "");

  const sections = useMemo(() => {
    if (section == null) return null;
    if (!sectionKey) return [];
    return sectionKey.split("|");
  }, [section, sectionKey]);

  useEffect(() => {
    return subscribeAllBanners((next) => {
      setRows(next);
      setLoading(false);
    });
  }, []);

  const list = useMemo(
    () => normalizeBanners(rows, true, sections),
    [rows, sections],
  );
  const mobileList = useMemo(
    () => normalizeBanners(rows, false, sections),
    [rows, sections],
  );

  // Avoid double-downloading both desktop and mobile banner images: wait until viewport known & mount only active variant
  if (isMobileViewport === null) return null;
  if (loading && !list.length && !mobileList.length) return null;
  if (!list.length && !mobileList.length) return null;

  const mobileItems = mobileList.length ? mobileList : list;

  if (isMobileViewport || mobileOnly) {
    return (
      <section className={`w-full max-w-full box-border overflow-hidden px-4 py-3 md:hidden ${className}`}>
        <div className="flex w-full max-w-full min-w-0 snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {mobileItems.map((b) => (
            <MobileBannerCard key={b.id} banner={b} />
          ))}
        </div>
      </section>
    );
  }

  if (!list.length) return null;

  return (
    <section className={`hidden py-6 md:block ${className}`}>
      <div className="w-full">
        <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {list.map((b) => (
            <div key={b.id} className="min-w-full snap-center">
              <DesktopBannerCard banner={b} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Same carousel as home top — for any section placement. */
export function SectionPromoBanner({
  section,
  className,
}: {
  section: string | string[];
  className?: string;
}) {
  return (
    <PromoBannerSection section={section} mobileOnly className={className} />
  );
}
