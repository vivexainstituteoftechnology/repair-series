/** URL-safe slug from display name (e.g. "AC Repair" → "ac-repair"). */
export function slugify(value: string): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** True when service is marked Coming Soon in Firestore. */
export function isComingSoonService(service: {
  comingSoon?: boolean | null;
  status?: string | null;
}): boolean {
  if (service.comingSoon === true) return true;
  return String(service.status ?? "").trim() === "Coming Soon";
}

function getServiceSegment(service: {
  id: string;
  slug?: string | null;
  name?: string | null;
  title?: string | null;
}): string {
  const explicit = String(service.slug ?? "").trim();
  if (explicit) return explicit;
  const name = String(service.name ?? service.title ?? "").trim();
  if (name) return slugify(name);
  return service.id;
}

export function getComingSoonPath(service: {
  id: string;
  slug?: string | null;
  name?: string | null;
  title?: string | null;
}): string {
  return `/coming-soon/${getServiceSegment(service)}`;
}

export function getServicePath(service: {
  id: string;
  slug?: string | null;
  name?: string | null;
  title?: string | null;
  status?: string | null;
}): string {
  if (isComingSoonService(service)) return getComingSoonPath(service);
  return `/services/${getServiceSegment(service)}`;
}

export function getBookPath(service: {
  id: string;
  slug?: string | null;
  name?: string | null;
  title?: string | null;
  status?: string | null;
}): string {
  if (isComingSoonService(service)) return getComingSoonPath(service);
  return getServicePath(service);
}

export function getCategoryPath(category: {
  id: string;
  slug?: string | null;
  name?: string | null;
  title?: string | null;
}): string {
  const explicit = String(category.slug ?? "").trim();
  if (explicit) return `/categories/${explicit}`;
  const name = String(category.name ?? category.title ?? "").trim();
  if (name) return `/categories/${slugify(name)}`;
  return `/categories/${category.id}`;
}

/** Legacy singular path — forwards to modern /categories/[id] path. */
export function getCategoryPathLegacy(category: {
  id: string;
  slug?: string | null;
  name?: string | null;
  title?: string | null;
}): string {
  return getCategoryPath(category);
}

export function getHierarchyPath(
  parts: Array<{ slug?: string | null; name?: string | null; title?: string | null; id: string }>,
): string {
  const segs = parts.map((p) => {
    const explicit = String(p.slug ?? "").trim();
    if (explicit) return explicit;
    const name = String(p.name ?? p.title ?? "").trim();
    if (name) return slugify(name);
    return p.id;
  });
  return `/${segs.filter(Boolean).join("/")}`;
}
