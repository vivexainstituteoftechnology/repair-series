"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import type { ServiceDoc } from "@/lib/booking/types";
import { getDb } from "@/lib/firebase/firestore";
import { onLocationChanged } from "@/lib/location/events";
import { getPublicCache, setPublicCache } from "@/lib/cache/offline-cache";

export type CatalogCategory = {
  id: string;
  name?: string;
  title?: string;
  slug?: string;
  icon?: string;
  image?: string;
  active?: boolean;
  isActive?: boolean;
};

export type CatalogServiceType = CatalogCategory;

type CatalogContextValue = {
  services: ServiceDoc[];
  categories: CatalogCategory[];
  serviceTypes: CatalogServiceType[];
  loading: boolean;
  version: number;
};

const CatalogContext = createContext<CatalogContextValue | null>(null);

function isActiveService(s: ServiceDoc): boolean {
  return String(s.status ?? "Active") === "Active";
}

const subscribeNoop = () => () => {};

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [services, setServices] = useState<ServiceDoc[]>([]);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [serviceTypes, setServiceTypes] = useState<CatalogServiceType[]>([]);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const hasDb = useSyncExternalStore(
    subscribeNoop,
    () => Boolean(getDb()),
    () => true,
  );

  useEffect(() => {
    const db = getDb();
    if (!db) {
      return;
    }

    let mounted = true;

    const load = async () => {
      try {
        const [cachedCats, cachedSvcs, cachedTypes] = await Promise.all([
          getPublicCache<CatalogCategory[]>("categories"),
          getPublicCache<ServiceDoc[]>("services"),
          getPublicCache<CatalogServiceType[]>("serviceTypes"),
        ]);
        if (mounted && (cachedCats?.data?.length || cachedSvcs?.data?.length || cachedTypes?.data?.length)) {
          if (cachedCats?.data?.length) setCategories(cachedCats.data);
          if (cachedSvcs?.data?.length) setServices(cachedSvcs.data);
          if (cachedTypes?.data?.length) setServiceTypes(cachedTypes.data);
          setLoading(false);
        }

        const [catSnap, svcSnap, typeSnap] = await Promise.all([
          getDocs(query(collection(db, "categories"), orderBy("name", "asc"))),
          getDocs(query(collection(db, "services"), orderBy("name", "asc"))),
          getDocs(collection(db, "serviceTypes")),
        ]);
        if (!mounted) return;
        const activeCategories = catSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as CatalogCategory)
          .filter((c) => c.active !== false && c.isActive !== false);
        const activeTypes = typeSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as CatalogServiceType)
          .filter((c) => c.active !== false && c.isActive !== false);
        const activeServices = svcSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as ServiceDoc)
          .filter(isActiveService);

        setCategories(activeCategories);
        setServiceTypes(activeTypes);
        setServices(activeServices);
        void Promise.all([
          setPublicCache("categories", activeCategories),
          setPublicCache("serviceTypes", activeTypes),
          setPublicCache("services", activeServices),
        ]);
      } catch {
        /* Keep cached state on offline failure */
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void load();

    return () => {
      mounted = false;
    };
  }, [version]);

  useEffect(() => {
    return onLocationChanged(() => setVersion((v) => v + 1));
  }, []);

  const effectiveLoading = hasDb && loading;
  const value = useMemo(
    () => ({ services, categories, serviceTypes, loading: effectiveLoading, version }),
    [services, categories, serviceTypes, effectiveLoading, version],
  );

  return (
    <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
  );
}

export function useCatalog(): CatalogContextValue {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error("useCatalog must be used within CatalogProvider");
  return ctx;
}
