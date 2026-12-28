import type { Metadata } from "next";
import { collection, getDocs } from "firebase/firestore";
import WallPanelClient from "./wall-panel-client";
import { getDb } from "@/lib/firebase/firestore";
import { hasFirebaseWebConfig } from "@/lib/firebase/client";
import {
  DEFAULT_WALL_PANEL_CATEGORIES,
  DEFAULT_WALL_PANEL_PRODUCTS,
} from "@/lib/wall-panel/seed-data";
import { SERVICE_CITIES, SITE_NAME, SITE_URL } from "@/lib/seo/site";
import { safeJsonLd } from "@/lib/seo/safe-json-ld";

const PAGE_TITLE = "Designer Wall Panels, Fluted Louvers & TV Unit Paneling Studio";
const PAGE_DESCRIPTION =
  "Explore 50+ designer charcoal fluted wall panels, wooden acoustic louvers, UV marble sheets, and custom TV unit paneling. Book a ₹49 doorstep swatch & 3D measure consultation across Gurugram, Hyderabad & Aligarh.";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/wall-panel` },
  openGraph: {
    title: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
    url: `${SITE_URL}/wall-panel`,
    siteName: SITE_NAME,
    type: "website",
    images: DEFAULT_WALL_PANEL_PRODUCTS[0]?.images?.[0]
      ? [{ url: DEFAULT_WALL_PANEL_PRODUCTS[0].images[0], alt: "Repair Series Wall Panels Studio" }]
      : undefined,
  },
  twitter: {
    card: "summary_large_image",
    title: `${PAGE_TITLE} | ${SITE_NAME}`,
    description: PAGE_DESCRIPTION,
  },
};

export default async function WallPanelServerPage() {
  let categories = DEFAULT_WALL_PANEL_CATEGORIES;
  let products = DEFAULT_WALL_PANEL_PRODUCTS;

  if (hasFirebaseWebConfig()) {
    const db = getDb();
    if (db) {
      try {
        const [catSnap, prodSnap] = await Promise.all([
          getDocs(collection(db, "wallPanelCategories")).catch(() => null),
          getDocs(collection(db, "wallPanelProducts")).catch(() => null),
        ]);
        if (catSnap && !catSnap.empty) {
          categories = catSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as typeof categories;
        }
        if (prodSnap && !prodSnap.empty) {
          products = prodSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as typeof products;
        }
      } catch {
        // Keep seeded defaults cleanly
      }
    }
  }

  const studioSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: `${SITE_NAME} Wall Panels Studio`,
    description: PAGE_DESCRIPTION,
    url: `${SITE_URL}/wall-panel`,
    provider: {
      "@type": "LocalBusiness",
      name: SITE_NAME,
      url: SITE_URL,
      telephone: "+919311788877",
    },
    areaServed: SERVICE_CITIES.map((city) => ({ "@type": "City", name: city })),
    offers: {
      "@type": "Offer",
      name: "Doorstep Swatch & 3D Wall Measurement Consultation",
      price: "49",
      priceCurrency: "INR",
      availability: "https://schema.org/InStock",
    },
  };

  const itemListSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Wall Panel Designs & Categories",
    itemListElement: [
      ...categories.filter((c) => c.active !== false).map((cat, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: cat.title || cat.name,
        url: `${SITE_URL}/wall-panel/category/${cat.id}`,
      })),
      ...products.filter((p) => p.active !== false).slice(0, 12).map((prod, idx) => ({
        "@type": "ListItem",
        position: categories.filter((c) => c.active !== false).length + idx + 1,
        name: prod.title || prod.name,
        url: `${SITE_URL}/wall-panel/${prod.id}`,
      })),
    ],
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Wall Panels Studio", item: `${SITE_URL}/wall-panel` },
    ],
  };

  return (
    <>
      {[studioSchema, itemListSchema, breadcrumbSchema].map((schema, idx) => (
        <script
          key={idx}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(schema) }}
        />
      ))}
      <WallPanelClient />
    </>
  );
}
