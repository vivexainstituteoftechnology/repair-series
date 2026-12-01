import { MetadataRoute } from "next";
import { collection, getDocs } from "firebase/firestore";
import { hasFirebaseWebConfig } from "@/lib/firebase/client";
import { getDb } from "@/lib/firebase/firestore";
import { citySlug, SERVICE_CITIES, SITE_URL } from "@/lib/seo/site";
import {
  APPLIANCE_SERVICES,
  GURGAON_LOCATIONS,
} from "@/lib/seo/gurgaon-locations";
import {
  DEFAULT_WALL_PANEL_CATEGORIES,
  DEFAULT_WALL_PANEL_PRODUCTS,
} from "@/lib/wall-panel/seed-data";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries = new Map<string, MetadataRoute.Sitemap[number]>();
  const addEntry = (item: MetadataRoute.Sitemap[number]) => {
    const cleanUrl = item.url.replace(/\/+$/, "") || SITE_URL;
    if (!entries.has(cleanUrl)) {
      entries.set(cleanUrl, { ...item, url: cleanUrl });
    }
  };

  // Core static website pages
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${SITE_URL}/service-areas`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.95,
    },
    {
      url: `${SITE_URL}/services`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/categories`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.85,
    },
    {
      url: `${SITE_URL}/wall-panel`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/about`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/contact`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.75,
    },
    {
      url: `${SITE_URL}/terms`,
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.4,
    },
    {
      url: `${SITE_URL}/privacy-policy`,
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.4,
    },
    {
      url: `${SITE_URL}/refund`,
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.4,
    },
    ...SERVICE_CITIES.map((city) => ({
      url: `${SITE_URL}/cities/${citySlug(city)}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.85,
    })),
  ];

  staticRoutes.forEach(addEntry);

  // Wall panel seeded collections & designs
  DEFAULT_WALL_PANEL_CATEGORIES.filter((c) => c.active !== false).forEach((cat) => {
    addEntry({
      url: `${SITE_URL}/wall-panel/category/${cat.id}`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    });
  });
  DEFAULT_WALL_PANEL_PRODUCTS.filter((p) => p.active !== false).forEach((prod) => {
    addEntry({
      url: `${SITE_URL}/wall-panel/${prod.id}`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    });
  });

  // All 188 unique Gurgaon location landing pages
  GURGAON_LOCATIONS.forEach((loc) => {
    addEntry({
      url: `${SITE_URL}/service-areas/${loc.slug}`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.85,
    });
  });

  // Top 30 Gurgaon locations x all core appliances = high-intent local landing pages
  const topLocations = GURGAON_LOCATIONS.slice(0, 30);
  topLocations.forEach((loc) => {
    APPLIANCE_SERVICES.forEach((srv) => {
      addEntry({
        url: `${SITE_URL}/service-areas/${loc.slug}/${srv.slug}`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    });
  });

  try {
    if (!hasFirebaseWebConfig()) return Array.from(entries.values());

    const db = getDb();
    if (!db) return Array.from(entries.values());

    const withTimeout = <T>(p: Promise<T>, ms = 2500): Promise<T> =>
      Promise.race([
        p,
        new Promise<T>((_, reject) => setTimeout(() => reject(new Error("Timeout")), ms)),
      ]);

    const [servicesSnapshot, categoriesSnapshot, wpCatSnapshot, wpProdSnapshot] =
      await Promise.all([
        withTimeout(getDocs(collection(db, "services"))).catch(() => null),
        withTimeout(getDocs(collection(db, "categories"))).catch(() => null),
        withTimeout(getDocs(collection(db, "wallPanelCategories"))).catch(() => null),
        withTimeout(getDocs(collection(db, "wallPanelProducts"))).catch(() => null),
      ]);

    if (categoriesSnapshot) {
      categoriesSnapshot.docs.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.active === false || data.isActive === false) return;
        const slug = String(data.slug || docSnap.id).trim();
        if (!slug) return;
        addEntry({
          url: `${SITE_URL}/categories/${slug}`,
          lastModified: now,
          changeFrequency: "weekly",
          priority: 0.7,
        });
      });
    }

    if (servicesSnapshot) {
      servicesSnapshot.docs.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.active === false || data.isActive === false) return;
        const slug = String(data.slug || docSnap.id).trim();
        if (!slug) return;
        addEntry({
          url: `${SITE_URL}/services/${slug}`,
          lastModified: now,
          changeFrequency: "weekly",
          priority: 0.65,
        });
      });
    }

    if (wpCatSnapshot) {
      wpCatSnapshot.docs.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.active === false) return;
        addEntry({
          url: `${SITE_URL}/wall-panel/category/${docSnap.id}`,
          lastModified: now,
          changeFrequency: "weekly",
          priority: 0.8,
        });
      });
    }

    if (wpProdSnapshot) {
      wpProdSnapshot.docs.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.active === false) return;
        addEntry({
          url: `${SITE_URL}/wall-panel/${docSnap.id}`,
          lastModified: now,
          changeFrequency: "weekly",
          priority: 0.8,
        });
      });
    }

    return Array.from(entries.values());
  } catch {
    return Array.from(entries.values());
  }
}
