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
          setIsScrolled(currentScrollY > 20);

          if (currentScrollY <= 40) {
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
  }, [isWallPanelRoute]);

  if (isWallPanelRoute) return null;

  const showSolidBackground = isScrolled || !isHomePage;
  const variant = showSolidBackground ? "onTheme" : "default";

  return (
    <>
      <header
        className={`md:hidden fixed top-0 left-0 right-0 z-[1000] w-full transition-[transform,background-color,box-shadow] duration-200 ease-out select-none will-change-transform ${
          showSolidBackground
            ? "bg-[#C45508] border-b border-[#A84706] shadow-md"
            : "bg-transparent border-b border-transparent shadow-none"
        }`}
        style={{
          paddingTop: "env(safe-area-inset-top, 0px)",
          transform: isScrollingDown
            ? "translate3d(0, -40px, 0)"
            : "translate3d(0, 0, 0)",
        }}
        aria-label="Mobile Navigation Header"
      >
        <div className="px-3.5 pt-2 pb-2.5 flex flex-col gap-1.5">
          <div
            className={`flex items-center justify-between gap-3 h-9 transition-opacity duration-200 ease-out ${
              isScrollingDown ? "opacity-0 pointer-events-none" : "opacity-100"
            }`}
          >
            <div className="shrink-0 max-w-[calc(100%-96px)]">
              <HeaderLocationDropdown variant={variant} />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <HeaderNotificationBell variant={variant} />
              <HeaderCartButton variant={variant} />
            </div>
          </div>

          <div className="w-full">
            <HeaderSearch variant={variant} />
          </div>
        </div>
      </header>
      <div
        className="md:hidden h-[calc(96px+env(safe-area-inset-top,0px))] shrink-0"
        aria-hidden="true"
      />
    </>
  );
}
