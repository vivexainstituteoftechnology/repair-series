"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Sparkles, CalendarCheck, Layers, UserRound } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";

interface DockItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
  matches: (pathname: string) => boolean;
}

const DOCK_ITEMS: DockItem[] = [
  {
    name: "Home",
    href: "/",
    icon: Home,
    matches: (pathname) => pathname === "/" || pathname.startsWith("/service-areas"),
  },
  {
    name: "Cleaning",
    href: "/cleaning",
    icon: Sparkles,
    matches: (pathname) =>
      pathname === "/cleaning" ||
      pathname.startsWith("/cleaning/") ||
      pathname.startsWith("/services") ||
      pathname.startsWith("/categories") ||
      pathname.startsWith("/category") ||
      pathname.startsWith("/search"),
  },
  {
    name: "Bookings",
    href: "/dashboard/bookings",
    icon: CalendarCheck,
    matches: (pathname) => pathname.startsWith("/dashboard/bookings"),
  },
  {
    name: "Wall Panels",
    href: "/wall-panel",
    icon: Layers,
    matches: (pathname) => pathname.startsWith("/wall-panel"),
  },
  {
    name: "Account",
    href: "/dashboard/profile",
    icon: UserRound,
    matches: (pathname) =>
      pathname.startsWith("/dashboard") && !pathname.startsWith("/dashboard/bookings"),
  },
];

export default function Dock() {
  const pathname = usePathname() || "/";
  const { user } = useAuth();
  const [hiddenOnScroll, setHiddenOnScroll] = useState<{ path: string; hidden: boolean }>({
    path: pathname,
    hidden: false,
  });
  const isVisible = hiddenOnScroll.path !== pathname || !hiddenOnScroll.hidden;
  const lastScrollY = useRef(0);

  // Global mobile & tablet scroll behavior:
  // When scrolling down, smoothly hide dock; when scrolling up, smoothly show dock.
  useEffect(() => {
    lastScrollY.current = typeof window !== "undefined" ? window.scrollY : 0;
    let ticking = false;
    const threshold = 10;

    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const currentScrollY = window.scrollY;
          let nextHidden = false;
          if (window.innerWidth < 1024) {
            if (currentScrollY <= 40) {
              nextHidden = false;
            } else if (currentScrollY > lastScrollY.current + threshold) {
              nextHidden = true;
            } else if (currentScrollY < lastScrollY.current - threshold) {
              nextHidden = false;
            } else {
              lastScrollY.current = currentScrollY;
              ticking = false;
              return;
            }
          }
          setHiddenOnScroll((prev) =>
            prev.path === pathname && prev.hidden === nextHidden
              ? prev
              : { path: pathname, hidden: nextHidden },
          );
          lastScrollY.current = currentScrollY;
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [pathname]);

  // Hide on focused cart/checkout, booking payment flows, and product detail page where bottom CTA is present
  const cleanPath = pathname.replace(/\/+$/, "") || "/";
  const isProductDetail = cleanPath.startsWith("/wall-panel/") && cleanPath !== "/wall-panel" && !cleanPath.startsWith("/wall-panel/category");
  const shouldHide =
    cleanPath === "/cart" ||
    cleanPath.startsWith("/cart/checkout") ||
    cleanPath.startsWith("/book/") ||
    cleanPath.startsWith("/auth") ||
    isProductDetail;

  if (shouldHide) return null;

  const handleHomeClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (href === "/" && pathname === "/") {
      e.preventDefault();
      try {
        window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
      } catch {
        window.scrollTo(0, 0);
      }
      document.documentElement?.scrollTo({ top: 0, left: 0, behavior: "smooth" });
      document.body?.scrollTo({ top: 0, left: 0, behavior: "smooth" });
    }
  };

  return (
    <nav
      aria-label="Floating Navigation Dock"
      style={{ bottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))" }}
      className={`fixed left-1/2 -translate-x-1/2 z-50 grid grid-cols-5 items-center w-[calc(100%-1rem)] max-w-xl sm:max-w-2xl box-border overflow-hidden gap-0.5 sm:gap-2 rounded-2xl border border-white/75 bg-white/80 px-1.5 py-1.5 sm:px-4 sm:py-2 shadow-[0_12px_40px_rgba(15,23,42,0.14),inset_0_1px_1px_rgba(255,255,255,0.9)] backdrop-blur-2xl backdrop-saturate-150 transition-all duration-300 ease-in-out hover:bg-white/90 animate-in fade-in ${
        isVisible
          ? "translate-y-0 opacity-100 pointer-events-auto"
          : "max-lg:translate-y-[200%] max-lg:opacity-0 max-lg:pointer-events-none lg:translate-y-0 lg:opacity-100"
      }`}
    >
      {DOCK_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = item.matches(pathname);
        const resolvedHref =
          item.href.startsWith("/dashboard") && !user ? "/auth" : item.href;

        return (
          <Link
            key={item.name}
            href={resolvedHref}
            onClick={(e) => handleHomeClick(e, item.href)}
            className={`group relative flex min-w-0 w-full flex-col items-center justify-center overflow-hidden rounded-xl px-1 sm:px-3 py-1.5 sm:py-2 transition-all duration-200 active:scale-95 ${
              isActive
                ? "text-[#C86A37]"
                : "text-slate-700 hover:text-slate-950 hover:bg-white/50"
            }`}
          >
            {/* Active Glass Pill Highlight */}
            {isActive && (
              <span className="absolute inset-0 -z-10 rounded-xl bg-white/90 ring-1 ring-[#C86A37]/30 shadow-[0_4px_14px_rgba(200,106,55,0.14),inset_0_1px_0_rgba(255,255,255,1)] transition-all duration-300" />
            )}

            <Icon
              size={19}
              strokeWidth={isActive ? 2.5 : 2}
              className={`shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                isActive ? "text-[#C86A37]" : "text-slate-700 group-hover:text-slate-950"
              }`}
            />

            <span
              className={`mt-0.5 max-w-full truncate text-center text-[10px] sm:text-xs leading-tight transition-colors duration-200 ${
                isActive
                  ? "font-bold text-[#C86A37]"
                  : "font-semibold text-slate-600 group-hover:text-slate-950"
              }`}
            >
              {item.name}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}