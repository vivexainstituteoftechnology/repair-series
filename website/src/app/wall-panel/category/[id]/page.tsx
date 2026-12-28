import type { Metadata } from "next";
import { doc, getDoc } from "firebase/firestore";
import WallPanelCategoryClient from "./wall-panel-category-client";
import { getDb } from "@/lib/firebase/firestore";
import { hasFirebaseWebConfig } from "@/lib/firebase/client";
import { DEFAULT_WALL_PANEL_CATEGORIES } from "@/lib/wall-panel/seed-data";
import { SITE_NAME, SITE_URL } from "@/lib/seo/site";
import type { WallPanelCategory } from "@/lib/wall-panel/models";
import { safeJsonLd } from "@/lib/seo/safe-json-ld";

type PageProps = {
  params: Promise<{ id: string }>;
};

export const dynamicParams = true;

export function generateStaticParams() {
  return DEFAULT_WALL_PANEL_CATEGORIES.map((c) => ({ id: c.id }));
}

async function resolveCategory(id: string): Promise<WallPanelCategory | null> {
  const seedMatch = DEFAULT_WALL_PANEL_CATEGORIES.find((c) => c.id === id) ?? null;
  if (!hasFirebaseWebConfig()) return seedMatch;
  const db = getDb();
  if (!db) return seedMatch;
  try {
    const snap = await getDoc(doc(db, "wallPanelCategories", id));
    if (snap.exists()) {
      return { id: snap.id, ...(snap.data() as Record<string, unknown>) } as WallPanelCategory;
    }
  } catch {
    // fallback below
  }
  return seedMatch;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const category = await resolveCategory(id);
  const name = category?.title || category?.name || "Wall Panel Collection";
  const description =
    category?.description ||
    `Explore ${name} designs, charcoal louvers, and custom wall installation by ${SITE_NAME}. Book a ₹49 doorstep swatch visit.`;
  const canonical = `${SITE_URL}/wall-panel/category/${id}`;

  return {
    title: `${name} — Wall Panels Studio`,
    description: description.slice(0, 160),
    alternates: { canonical },
    openGraph: {
      title: `${name} | ${SITE_NAME} Wall Panels Studio`,
      description: description.slice(0, 160),
      url: canonical,
      siteName: SITE_NAME,
      type: "website",
      ...(category?.image ? { images: [{ url: category.image, alt: name }] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: `${name} | ${SITE_NAME}`,
      description: description.slice(0, 160),
      ...(category?.image ? { images: [category.image] } : {}),
    },
  };
}

export default async function WallPanelCategoryServerPage({ params }: PageProps) {
  const { id } = await params;
  const category = await resolveCategory(id);
  const name = category?.title || category?.name || "Wall Panel Collection";
  const canonical = `${SITE_URL}/wall-panel/category/${id}`;

  const collectionSchema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name,
    description:
      category?.description ||
      `Browse ${name} decorative architectural panels installed across Gurugram, Hyderabad, and Aligarh.`,
    url: canonical,
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Wall Panels Studio", item: `${SITE_URL}/wall-panel` },
      { "@type": "ListItem", position: 3, name, item: canonical },
    ],
  };

  return (
    <>
      {[collectionSchema, breadcrumbSchema].map((schema, idx) => (
        <script
          key={idx}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(schema) }}
        />
      ))}
      <WallPanelCategoryClient />
    </>
  );
}
