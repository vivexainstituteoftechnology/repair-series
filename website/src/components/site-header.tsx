"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Container } from "@/components/container";
import { HeaderCartButton } from "@/components/header/header-cart";
import { HeaderLocationDropdown } from "@/components/header/header-location";
import { HeaderNotificationBell } from "@/components/header/header-notifications";
import { HeaderSearch } from "@/components/header/header-search";
import { BrandLogo } from "@/components/ui/brand-logo";

export function SiteHeader() {
  const pathname = usePathname() || "/";

  // Hide on dedicated Wall Panels studio screens and full-screen auth flow
  if (pathname.startsWith("/wall-panel") || pathname.startsWith("/auth")) return null;

  const handleHomeClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (pathname === "/") {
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
    <>
      <header className="fixed top-0 left-0 right-0 z-[1000] hidden border-b border-slate-200/80 bg-white/95 backdrop-blur-md md:block transition-[background-color,box-shadow] duration-200 [transform:translateZ(0)] will-change-transform">
        <Container className="flex h-[76px] items-center justify-between gap-4 lg:gap-6">
        {/* Left: Brand Logo & Location Pill */}
        <div className="flex items-center gap-4 lg:gap-6 shrink-0">
          <Link
            href="/"
            onClick={handleHomeClick}
            className="flex items-center gap-2.5 transition-transform active:scale-95"
          >
            <div className="flex size-10 items-center justify-center rounded-2xl bg-white p-1 border border-slate-200 shadow-xs">
              <BrandLogo
                variant="header"
                alt="Repair Series Logo"
                priority
                width={32}
                height={32}
                className="size-8 object-contain"
              />
            </div>
            <div className="flex flex-col">
              <span className="font-extrabold text-lg tracking-tight text-slate-900 leading-tight">
                Repair<span className="text-[#C86A37]"> Series</span>
              </span>
            </div>
          </Link>

          {/* Urban Company style In 15 mins Location Pill */}
          <HeaderLocationDropdown />
        </div>

        {/* Center: Search Bar */}
        <div className="flex flex-1 items-center justify-center">
          <HeaderSearch />
        </div>

        {/* Right: Notifications & Cart */}
        <div className="flex shrink-0 items-center gap-2.5">
          <HeaderNotificationBell />
          <HeaderCartButton />
        </div>
      </Container>
      </header>
      <div className="hidden md:block h-[77px] shrink-0" aria-hidden="true" />
    </>
  );
}
