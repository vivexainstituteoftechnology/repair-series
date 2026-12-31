/**
 * Versioned IndexedDB public catalog cache (stale-while-revalidate).
 * STRICT SECURITY ALLOWLIST: only non-sensitive public catalog collections/settings may be stored.
 * Never caches OTPs, tokens, KYC, Aadhaar/PAN, Razorpay secrets, payments, or private bookings.
 */

const DB_NAME = "rs_public_cache_v1";
const DB_VERSION = 1;
const STORE_NAME = "catalog_entries";
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const LS_FALLBACK_PREFIX = "rs_pub_v1:";

export const ALLOWED_PUBLIC_CACHE_KEYS = new Set([
  "categories",
  "services",
  "coming_soon",
  "serviceTypes",
  "serviceCategories",
  "banners",
  "homeSections",
  "faqs",
  "settings_general",
  "settings_heroMarketplace",
  "settings_customerLogo_v2",
  "wallPanelCategories",
  "wallPanelProducts",
  "wallPanelSections",
  "wallPanelBanners",
]);

export type CachedEnvelope<T> = {
  key: string;
  data: T;
  updatedAt: number;
  stale: boolean;
};

function assertAllowedKey(key: string): boolean {
  return ALLOWED_PUBLIC_CACHE_KEYS.has(key);
}

function toPlainJsonSafe<T>(value: T): T {
  const seen = new WeakSet();
  const sanitize = (val: unknown): unknown => {
    if (val === null || val === undefined) return val;
    if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
      return val;
    }
    if (typeof val === "function" || typeof val === "symbol") {
      return undefined;
    }
    if (val instanceof Date) {
      return val.toISOString();
    }
    if (typeof val === "object") {
      const maybeTs = val as { toMillis?: () => number; seconds?: number };
      if (typeof maybeTs.toMillis === "function") {
        try {
          return maybeTs.toMillis();
        } catch {
          return undefined;
        }
      }
      if (seen.has(val)) return undefined;
      seen.add(val);
      if (Array.isArray(val)) {
        return val.map((item) => sanitize(item)).filter((item) => item !== undefined);
      }
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        const cleaned = sanitize(v);
        if (cleaned !== undefined) out[k] = cleaned;
      }
      return out;
    }
    return undefined;
  };
  return sanitize(value) as T;
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getPublicCache<T>(
  key: string,
  ttlMs = DEFAULT_TTL_MS,
): Promise<CachedEnvelope<T> | null> {
  if (!assertAllowedKey(key) || typeof window === "undefined") return null;

  const db = await openCacheDb();
  if (db) {
    try {
      const record = await new Promise<{ key: string; data: T; updatedAt: number } | undefined>(
        (resolve) => {
          const tx = db.transaction(STORE_NAME, "readonly");
          const store = tx.objectStore(STORE_NAME);
          const req = store.get(key);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(undefined);
        },
      );
      db.close();
      if (record && record.data !== undefined) {
        return {
          key,
          data: record.data,
          updatedAt: Number(record.updatedAt) || 0,
          stale: Date.now() - (Number(record.updatedAt) || 0) > ttlMs,
        };
      }
    } catch {
      db.close();
    }
  }

  try {
    const raw = window.localStorage.getItem(`${LS_FALLBACK_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data: T; updatedAt: number };
    if (!parsed || parsed.data === undefined) return null;
    return {
      key,
      data: parsed.data,
      updatedAt: Number(parsed.updatedAt) || 0,
      stale: Date.now() - (Number(parsed.updatedAt) || 0) > ttlMs,
    };
  } catch {
    return null;
  }
}

export async function setPublicCache<T>(key: string, data: T): Promise<void> {
  if (!assertAllowedKey(key) || typeof window === "undefined") return;
  const safeData = toPlainJsonSafe(data);
  const record = {
    key,
    data: safeData,
    updatedAt: Date.now(),
  };

  const db = await openCacheDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      db.close();
      return;
    } catch {
      db.close();
    }
  }

  try {
    const serialized = JSON.stringify({ data: safeData, updatedAt: record.updatedAt });
    if (serialized.length < 350_000) {
      window.localStorage.setItem(`${LS_FALLBACK_PREFIX}${key}`, serialized);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function clearPublicCatalogCache(): Promise<void> {
  if (typeof window === "undefined") return;
  const db = await openCacheDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {}
    db.close();
  }
  try {
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(LS_FALLBACK_PREFIX)) {
        window.localStorage.removeItem(k);
      }
    }
  } catch {}
}
