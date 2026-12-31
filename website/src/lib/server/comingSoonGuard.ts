import type { Firestore } from "firebase-admin/firestore";
import { isEntityComingSoon } from "@/lib/catalog/coming-soon";

export function throwComingSoonError(): never {
  throw Object.assign(new Error("This service is coming soon"), {
    status: 400,
    code: "SERVICE_COMING_SOON",
  });
}

/**
 * Verifies none of the requested services, their parent categories,
 * or their parent service types are marked `comingSoon: true`
 * (or legacy `status: "Coming Soon"`).
 */
export async function assertServicesNotComingSoon(
  db: Firestore,
  serviceIds: string[],
): Promise<void> {
  const uniqueIds = [...new Set(serviceIds.map((id) => String(id || "").trim()).filter(Boolean))];
  if (!uniqueIds.length) return;

  const svcSnaps = await db.getAll(...uniqueIds.map((id) => db.doc(`services/${id}`)));
  const categoryIds = new Set<string>();
  const serviceTypeIds = new Set<string>();
  for (const snap of svcSnaps) {
    if (!snap.exists) continue;
    const data = (snap.data() || {}) as Record<string, unknown>;
    if (isEntityComingSoon(data)) {
      throwComingSoonError();
    }
    const catId = String(data.categoryId ?? data.category_id ?? "").trim();
    if (catId) categoryIds.add(catId);
    const stId = String(data.serviceTypeId ?? data.service_type_id ?? "").trim();
    if (stId) serviceTypeIds.add(stId);
  }

  if (categoryIds.size > 0) {
    const catSnaps = await db.getAll(...[...categoryIds].map((id) => db.doc(`categories/${id}`)));
    for (const snap of catSnaps) {
      if (!snap.exists) continue;
      const data = (snap.data() || {}) as Record<string, unknown>;
      if (isEntityComingSoon(data)) {
        throwComingSoonError();
      }
      const stId = String(data.serviceTypeId ?? data.service_type_id ?? "").trim();
      if (stId) serviceTypeIds.add(stId);
    }
  }

  if (serviceTypeIds.size > 0) {
    const stSnaps = await db.getAll(
      ...[...serviceTypeIds].map((id) => db.doc(`serviceTypes/${id}`)),
    );
    for (const snap of stSnaps) {
      if (!snap.exists) continue;
      const data = (snap.data() || {}) as Record<string, unknown>;
      if (isEntityComingSoon(data)) {
        throwComingSoonError();
      }
    }
  }
}

/**
 * Verifies the Wall Panel vertical is not marked Coming Soon in `settings/featureFlags`.
 */
export async function assertWallPanelNotComingSoon(db: Firestore): Promise<void> {
  const snap = await db.doc("settings/featureFlags").get();
  if (!snap.exists) return;
  const data = (snap.data() || {}) as Record<string, unknown>;
  const verticals = (data.verticals || {}) as Record<string, unknown>;
  if (verticals.wallPanelComingSoon === true) {
    throwComingSoonError();
  }
}
