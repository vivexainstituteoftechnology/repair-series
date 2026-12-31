"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Capacitor } from "@capacitor/core";
import { BrandLogo } from "@/components/ui/brand-logo";
import { usePathname } from "next/navigation";
import { Container } from "@/components/container";
import { getCityPath, SERVICE_CITIES } from "@/lib/seo/site";

const subscribeNoop = () => () => {};

// Inline SVG for the Instagram icon
function InstagramIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

// Inline SVG for the Google Play Store icon
function PlayStoreIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      viewBox="0 0 24 24"
      fill="currentColor"
    >
      <path d="M3,20.5V3.5C3,2.91 3.34,2.39 3.84,2.15L13.69,12L3.84,21.85C3.34,21.6 3,21.09 3,20.5M16.81,15.12L6.05,21.34L14.54,12.85L16.81,15.12M20.16,10.81C20.5,11.08 20.75,11.5 20.75,12C20.75,12.5 20.53,12.9 20.18,13.18L17.89,14.5L15.39,12L17.89,9.5L20.16,10.81M6.05,2.66L16.81,8.88L14.54,11.15L6.05,2.66Z" />
    </svg>
  );
}

export function SiteFooter() {
  const pathname = usePathname() || "/";
  const isNativeApp = useSyncExternalStore(
    subscribeNoop,
    () => Capacitor.isNativePlatform(),
    () => false,
  );
  if (isNativeApp) return null;
  if (pathname.startsWith("/wall-panel") || pathname.startsWith("/auth")) return null;
  const isHome = pathname === "/";

  return (
    <footer
      className={`${
        isHome ? "block" : "hidden md:block"
      } mt-auto overflow-x-clip border-t border-slate-200/80 bg-[#f3f4f6] pt-8 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] text-black md:pt-12 md:pb-14`}
    >
      <Container>
        {/* Top Logo Section */}
        <div className="mb-7 md:mb-10">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-xl font-extrabold text-slate-900 transition-opacity hover:opacity-90 md:gap-3 md:text-2xl"
          >
            <div className="flex size-9 items-center justify-center rounded-2xl border border-slate-200 bg-white p-1 shadow-xs md:size-10">
              <BrandLogo variant="header" alt="Repair Series" width={32} height={32} className="size-7 object-contain md:size-8" />
            </div>
            <span>
              Repair<span className="text-[#C86A37]"> Series</span>
            </span>
          </Link>
        </div>

        {/* Responsive 2x2 (mobile) -> 4-column (desktop) Grid */}
        <div className="mb-8 grid grid-cols-2 gap-x-5 gap-y-7 md:mb-12 md:grid-cols-4 md:gap-8">
          
          {/* Column 1: Company */}
          <div>
            <h5 className="mb-5 text-[1.1rem] font-semibold text-black">
              Company
            </h5>
            <ul className="space-y-3.5">
              {[
                { label: "About us", href: "/about" },
                { label: "Terms & conditions", href: "/terms" },
                { label: "Privacy policy", href: "/privacy-policy" },
                { label: "Refund policy", href: "/refund" },
              ].map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    prefetch={false}
                    className="text-[0.95rem] text-gray-600 transition-colors hover:text-black"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 2: For customers */}
          <div>
            <h5 className="mb-5 text-[1.1rem] font-semibold text-black">
              For customers
            </h5>
            <ul className="space-y-3.5">
              {[
                { label: "Cleaning Services", href: "/cleaning" },
                { label: "Gurgaon Service Areas", href: "/service-areas" },
                ...SERVICE_CITIES.map((city) => ({
                  label: `Services in ${city}`,
                  href: getCityPath(city),
                })),
                { label: "RS Reviews", href: "https://www.google.com/maps/place/Repair+Series/@28.4012186,76.9557952,17z/data=!4m8!3m7!1s0x390d3d26e8925053:0x7fb0e356f61ef7c4!8m2!3d28.4012186!4d76.9557952!9m1!1b1!16s%2Fg%2F11yzq3gt89?entry=ttu&g_ep=EgoyMDI2MDYyNC4wIKXMDSoASAFQAw%3D%3D" },
                { label: "Contact us", href: "/contact" },
              ].map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    className="text-[0.95rem] text-gray-600 transition-colors hover:text-black"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: For professionals */}
          <div>
            <h5 className="mb-5 text-[1.1rem] font-semibold text-black">
              For professionals
            </h5>
            <ul className="space-y-3.5">
              <li>
                <Link
                  href="/contact"
                  className="text-[0.95rem] text-gray-600 transition-colors hover:text-black"
                >
                  Join as a Service Partner
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 4: Social links & Apps */}
          <div>
            <h5 className="mb-5 text-[1.1rem] font-semibold text-black">
              Social links
            </h5>
            
            {/* Social Icons (Rounded) */}
            <div className="mb-6 flex gap-3">
              <a
                href="https://www.instagram.com/repairseries/"
                target="_blank"
                rel="noreferrer"
                className="flex size-[42px] items-center justify-center rounded-full border border-gray-300 bg-white text-black transition-colors hover:bg-gray-100"
                aria-label="Instagram"
              >
                <InstagramIcon className="size-5" />
              </a>
              {/* You can duplicate the <a> tag above for Twitter/Facebook/LinkedIn icons if needed */}
            </div>

            {/* App Badges */}
            <div className="flex flex-col gap-3">
              <a
                href="https://play.google.com/store/apps/details?id=com.repairseries.app"
                className="inline-flex h-[42px] w-[140px] items-center gap-2 rounded bg-black px-3 py-1 text-white transition-opacity hover:opacity-85"
              >
                <PlayStoreIcon className="size-6 text-white" />
                <div className="flex flex-col items-start justify-center">
                  <span className="text-[8px] font-medium uppercase tracking-wide text-white/80">
                    Get it on
                  </span>
                  <span className="text-[13px] font-semibold leading-tight text-white">
                    Google Play
                  </span>
                </div>
              </a>
            </div>
          </div>
        </div>

        {/* Gurgaon Local SEO Coverage Strip */}
        <div className="mb-10 rounded-2xl border border-gray-200/80 bg-white/60 p-5 backdrop-blur-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-[#C45508]">
              Doorstep Appliance Repair Across Gurgaon
            </span>
            <Link href="/service-areas" className="text-xs font-bold text-slate-900 hover:text-[#C45508] transition-colors">
              View All 188 Locations &rarr;
            </Link>
          </div>
          <p className="text-xs text-gray-500 mb-3">
            Same-day certified AC, washing machine, refrigerator, microwave &amp; RO service available in:
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-gray-600">
            {[
              { name: "Palam Vihar", href: "/service-areas/palam-vihar" },
              { name: "Sector 23", href: "/service-areas/sector-23-gurgaon" },
              { name: "DLF Phase 1-5", href: "/service-areas/dlf-phase-3" },
              { name: "Cyber City", href: "/service-areas/dlf-cyber-city" },
              { name: "Golf Course Road", href: "/service-areas/sector-54-gurgaon" },
              { name: "Sector 56", href: "/service-areas/sector-56-gurgaon" },
              { name: "Sohna Road", href: "/service-areas/sohna-road" },
              { name: "Sector 48", href: "/service-areas/sector-48-gurgaon" },
              { name: "Nirvana Country", href: "/service-areas/nirvana-country" },
              { name: "South City", href: "/service-areas/south-city-1" },
              { name: "Dwarka Expressway", href: "/service-areas/sector-102-gurgaon" },
              { name: "New Gurgaon", href: "/service-areas/sector-82-gurgaon" },
              { name: "Sector 37D", href: "/service-areas/sector-37d-gurgaon" },
              { name: "Old Gurgaon", href: "/service-areas/sector-14-gurgaon" },
              { name: "Civil Lines", href: "/service-areas/civil-lines" },
              { name: "Sushant Lok", href: "/service-areas/sushant-lok-1" },
            ].map((loc) => (
              <Link
                key={loc.name}
                href={loc.href}
                className="hover:text-[#C45508] transition-colors"
              >
                {loc.name}
              </Link>
            ))}
          </div>
        </div>

        {/* Footer Bottom (Copyright Line) */}
        <div className="border-t border-gray-300 pt-6 text-[0.85rem] text-gray-500">
          <p>
            &copy; Copyright {new Date().getFullYear()} Repair Series. All rights reserved.
          </p>
        </div>
      </Container>
    </footer>
  );
}