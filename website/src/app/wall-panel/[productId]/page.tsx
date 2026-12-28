import type { Metadata } from "next";
import { doc, getDoc } from "firebase/firestore";
import WallPanelProductClient from "./wall-panel-product-client";
import { getDb } from "@/lib/firebase/firestore";
import { hasFirebaseWebConfig } from "@/lib/firebase/client";
import { DEFAULT_WALL_PANEL_PRODUCTS } from "@/lib/wall-panel/seed-data";
import { SITE_NAME, SITE_URL } from "@/lib/seo/site";
import type { WallPanelProduct } from "@/lib/wall-panel/models";
import { safeJsonLd } from "@/lib/seo/safe-json-ld";

type PageProps = {
  params: Promise<{ productId: string }>;
};

export const dynamicParams = true;

export function generateStaticParams() {
  return DEFAULT_WALL_PANEL_PRODUCTS.map((p) => ({ productId: p.id }));
}

async function resolveProduct(productId: string): Promise<WallPanelProduct | null> {
  const seedMatch = DEFAULT_WALL_PANEL_PRODUCTS.find((p) => p.id === productId) ?? null;
  if (!hasFirebaseWebConfig()) return seedMatch;
  const db = getDb();
  if (!db) return seedMatch;
  try {
    const snap = await getDoc(doc(db, "wallPanelProducts", productId));
    if (snap.exists()) {
      return { id: snap.id, ...(snap.data() as Record<string, unknown>) } as WallPanelProduct;
    }
  } catch {
    // fallback below
  }
  return seedMatch;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { productId } = await params;
  const product = await resolveProduct(productId);
  const titleName = product?.title || product?.name || "Wall Panel Design";
  const priceText = product?.price ? ` Starting at ₹${product.price.toLocaleString("en-IN")}.` : "";
  const description = (
    product?.tagline ||
    product?.description ||
    `Install ${titleName} with 48-hour dust-free installation & 10-year structural warranty.${priceText}`
  ).slice(0, 160);
  const canonical = `${SITE_URL}/wall-panel/${productId}`;
  const mainImage = product?.images?.[0];

  return {
    title: `${titleName} — Wall Panels Studio`,
    description,
    alternates: { canonical },
    openGraph: {
      title: `${titleName} | ${SITE_NAME} Wall Panels`,
      description,
      url: canonical,
      siteName: SITE_NAME,
      type: "website",
      ...(mainImage ? { images: [{ url: mainImage, alt: titleName }] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: `${titleName} | ${SITE_NAME}`,
      description,
      ...(mainImage ? { images: [mainImage] } : {}),
    },
  };
}

export default async function WallPanelProductServerPage({ params }: PageProps) {
  const { productId } = await params;
  const product = await resolveProduct(productId);
  const titleName = product?.title || product?.name || "Wall Panel Design";
  const canonical = `${SITE_URL}/wall-panel/${productId}`;

  const productSchema = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: titleName,
    description:
      product?.description ||
      product?.tagline ||
      `Architectural wall panel package installed across Gurugram, Hyderabad, and Aligarh.`,
    image: product?.images?.length ? product.images : [`${SITE_URL}/web-app-manifest-512x512.png`],
    brand: { "@type": "Brand", name: SITE_NAME },
    category: product?.categoryName || "Wall Panels",
    url: canonical,
    offers: {
      "@type": "Offer",
      priceCurrency: "INR",
      price: String(product?.price ?? 16999),
      availability: "https://schema.org/InStock",
      url: canonical,
      seller: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    },
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Wall Panels Studio", item: `${SITE_URL}/wall-panel` },
      ...(product?.categoryId
        ? [
            {
              "@type": "ListItem",
              position: 3,
              name: product.categoryName || "Collection",
              item: `${SITE_URL}/wall-panel/category/${product.categoryId}`,
            },
          ]
        : []),
      {
        "@type": "ListItem",
        position: product?.categoryId ? 4 : 3,
        name: titleName,
        item: canonical,
      },
    ],
  };

  return (
    <>
      {[productSchema, breadcrumbSchema].map((schema, idx) => (
        <script
          key={idx}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(schema) }}
        />
      ))}
      <WallPanelProductClient />
    </>
  );
}
