"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { HeaderLocationDropdown } from "@/components/header/header-location";
import { HeaderCartButton } from "@/components/header/header-cart";
import { HeaderNotificationBell } from "@/components/header/header-notifications";
import { HeaderSearch } from "@/components/header/header-search";

export function MobileGlobalHeader() {
  const pathname = usePathname() || "/";
  const [isScrolled, setIsScrolled] = useState(false);
  const [isScrollingDown, setIsScrollingDown] = useState(false);
  const lastScrollY = useRef(0);

  const isHomePage = pathname === "/" || pathname.startsWith("/service-areas");
  const isWallPanelRoute = pathname.startsWith("/wall-panel");

  useEffect(() => {
    if (isWallPanelRoute) return;

    let ticking = false;
    const threshold = 8;

    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const currentScrollY = window.scrollY;
          setIsScrolled(currentScrollY > (isHomePage ? 120 : 20));

          if (currentScrollY <= 60) {
            setIsScrollingDown(false);
          } else if (currentScrollY > lastScrollY.current + threshold) {
            setIsScrollingDown(true);
          } else if (currentScrollY < lastScrollY.current - threshold) {
            setIsScrollingDown(false);
          }

          lastScrollY.current = currentScrollY;
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener("scroll", handleScroll);
    };
  }, [isWallPanelRoute, isHomePage]);

  if (isWallPanelRoute) return null;

  const showSolidBackground = isScrolled || !isHomePage;
  const locationVariant = showSolidBackground ? "onTheme" : "overlay";
  const searchVariant = showSolidBackground ? "onTheme" : "default";

  return (
    <>
      <header
        className={`md:hidden fixed top-0 left-0 right-0 z-[1000] w-full select-none will-change-transform transition-[transform,background-color,box-shadow,backdrop-filter] duration-250 ease-out ${
          showSolidBackground
            ? "bg-[#C45508]/95 backdrop-blur-md border-b border-[#A84706]/80 shadow-md"
            : "bg-gradient-to-b from-black/55 via-black/25 to-transparent border-b border-transparent shadow-none"
        }`}
        style={{
          paddingTop: "env(safe-area-inset-top, 0px)",
          transform: isScrollingDown
            ? "translate3d(0, -48px, 0)"
            : "translate3d(0, 0, 0)",
        }}
        aria-label="Mobile Navigation Header"
      >
        <div className="px-3.5 pt-2.5 pb-3 flex flex-col gap-2.5">
          {/* Row 1: Overlaid ETA + Location (Left) + Bell/Cart (Right) */}
          <div
            className={`flex items-center justify-between gap-3 min-h-[40px] transition-opacity duration-200 ease-out ${
              isScrollingDown ? "opacity-0 pointer-events-none" : "opacity-100"
            }`}
          >
            <div className="min-w-0 flex-1 pr-2">
              <HeaderLocationDropdown variant={locationVariant} />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <HeaderNotificationBell variant={showSolidBackground ? "onTheme" : "default"} />
              <HeaderCartButton variant={showSolidBackground ? "onTheme" : "default"} />
            </div>
          </div>

          {/* Row 2: Pill-shaped Search Bar overlaid cleanly on the hero banner */}
          <div className="w-full">
            <HeaderSearch variant={searchVariant} />
          </div>
        </div>
      </header>
      {/* Only reserve top spacer on non-homepage routes; homepage hero banner sits full-bleed underneath */}
      {!isHomePage ? (
        <div className="md:hidden h-[106px] shrink-0" aria-hidden="true" />
      ) : null}
    </>
  );
}
