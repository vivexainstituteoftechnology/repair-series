import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SiteFooter } from "@/components/site-footer";
import Dock from "@/components/dock";
import { SiteHeader } from "@/components/site-header";
import { MobileAppHeader } from "@/components/mobile-app-header";
import { AppProviders } from "@/components/providers";
import { SplashScreen } from "@/components/splash-screen";
import { CartDrawer } from "@/components/cart/cart-drawer";
import { FloatingCartBar } from "@/components/home/floating-cart-bar";
import { ServiceDetailModal } from "@/components/services/service-detail-modal";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { getServerCustomerBrandLogo } from "@/lib/branding/brand-logo-server";
import { getOptimizedLogoUrl } from "@/lib/branding/logo";
import {
  buildDefaultDescription,
  buildDefaultTitle,
  SITE_NAME,
  SITE_URL,
} from "@/lib/seo/site";

const defaultDescription = buildDefaultDescription();

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#C86A37",
};

export const metadata: Metadata = {
  title: {
    default: buildDefaultTitle(),
    template: `%s · ${SITE_NAME}`,
  },
  description: defaultDescription,
  keywords: [
    "AC Repair Gurgaon",
    "Appliance Repair Gurgaon",
    "AC Repair Near Me",
    "Home Appliance Repair in Gurgaon",
    "AC Repair Palam Vihar",
    "Washing Machine Repair Gurgaon",
    "Refrigerator Repair Gurgaon",
    "RO Service Gurgaon",
    "Chimney Cleaning Gurgaon",
    "Microwave Repair Gurgaon",
    "Geyser Repair Gurgaon",
    "TV Repair Gurgaon",
    "Doorstep Appliance Repair",
    "Best Appliance Repair Near Me",
  ],
  metadataBase: new URL(SITE_URL),
  alternates: {
    canonical: SITE_URL,
  },
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    url: SITE_URL,
    title: buildDefaultTitle(),
    description: defaultDescription,
    locale: "en_IN",
    images: [
      {
        url: "/web-app-manifest-512x512.png",
        width: 512,
        height: 512,
        alt: SITE_NAME,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: buildDefaultTitle(),
    description: defaultDescription,
    images: ["/web-app-manifest-512x512.png"],
  },
};

const SPLASH_BOOT_SCRIPT = `(function(){try{
  if(/bot|googlebot|crawler|spider|robot|crawling|lighthouse|inspection/i.test(navigator.userAgent)) return;
  var p=location.pathname||'';
  if(p.indexOf('/service-areas')===0||p.indexOf('/wall-panel')===0||p.indexOf('/dev')===0) return;
  if(!sessionStorage.getItem('rs_splash_shown')){
    document.documentElement.setAttribute('data-rs-boot','splash');
  }
}catch(e){}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const brandLogo = await getServerCustomerBrandLogo();
  const preloadLogoUrl = brandLogo.url
    ? getOptimizedLogoUrl(brandLogo.url, "header", brandLogo.updatedAt)
    : "";

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className="font-sans h-full antialiased"
    >
      <head>
        <link
          rel="preload"
          href="/fonts/open-sans-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        {preloadLogoUrl ? (
          <link
            rel="preload"
            as="image"
            href={preloadLogoUrl}
            fetchPriority="high"
          />
        ) : null}
        <meta name="apple-mobile-web-app-title" content={SITE_NAME} />
        <script dangerouslySetInnerHTML={{ __html: SPLASH_BOOT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col bg-[#F8F6F4] text-foreground md:bg-background">
        <AppProviders initialBrandLogo={brandLogo}>
          <SplashScreen />
          <PullToRefresh>
            <div id="rs-app-shell" className="flex min-h-full flex-col">
              <CartDrawer />
              <ServiceDetailModal />
              <SiteHeader />
              <MobileAppHeader />
              <main className="flex-1 pb-6 md:pb-10">{children}</main>
              <SiteFooter />
              <FloatingCartBar />
              <Dock />
            </div>
          </PullToRefresh>
        </AppProviders>
      </body>
    </html>
  );
}
