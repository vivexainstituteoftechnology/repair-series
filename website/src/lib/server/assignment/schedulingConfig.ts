import type { Firestore } from "firebase-admin/firestore";
import {
  DEFAULT_SCHEDULING_SETTINGS,
  normalizeSchedulingSettings,
  type SchedulingSettings,
} from "@/lib/booking/scheduling";

const CACHE_TTL_MS = 5000;
let cached: { value: SchedulingSettings; expiresAt: number } | null = null;

/**
 * Loads normalized scheduling settings from Firestore `settings/scheduling` with a short TTL cache.
 */
export async function loadServerSchedulingSettings(
  db: Firestore,
  options?: { bypassCache?: boolean },
): Promise<SchedulingSettings> {
  const now = Date.now();
  if (!options?.bypassCache && cached && cached.expiresAt > now) {
    return cached.value;
  }
  try {
    const snap = await db.doc("settings/scheduling").get();
    const value = normalizeSchedulingSettings(
      snap.exists ? (snap.data() as Record<string, unknown>) : undefined,
    );
    cached = { value, expiresAt: now + CACHE_TTL_MS };
    return value;
  } catch {
    return {
      ...DEFAULT_SCHEDULING_SETTINGS,
      workingHours: { ...DEFAULT_SCHEDULING_SETTINGS.workingHours },
    };
  }
}

export function clearServerSchedulingCache() {
  cached = null;
}
