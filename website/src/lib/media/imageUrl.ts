const HTTPS_UPGRADE_HOSTS = [
  "res.cloudinary.com",
  "firebasestorage.googleapis.com",
  "storage.googleapis.com",
  "lh3.googleusercontent.com",
  "images.unsplash.com",
];

export function isGifUrl(src: string): boolean {
  if (!src) return false;
  const clean = src.split("?")[0].toLowerCase();
  return (
    clean.endsWith(".gif") ||
    src.toLowerCase().includes(".gif?") ||
    src.toLowerCase().includes("format=gif")
  );
}

/**
 * Normalizes an image URL/path for safe web and Capacitor WebView rendering:
 * - Trims whitespace
 * - Upgrades known CDN http:// URLs to https:// to avoid mixed-content blocks
 * - Rejects empty/placeholder-only invalid values
 */
export function normalizeImageUrl(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s) return "";
  if (s.startsWith("data:") || s.startsWith("blob:") || s.startsWith("/")) {
    return s;
  }
  if (/^http:\/\//i.test(s)) {
    const lower = s.toLowerCase();
    if (HTTPS_UPGRADE_HOSTS.some((h) => lower.includes(h))) {
      return `https://${s.slice(7)}`;
    }
    return s;
  }
  if (/^https:\/\//i.test(s)) {
    return s;
  }
  // Ignore malformed non-URL strings (e.g. "undefined", "null", bare filenames)
  return "";
}

export function isCloudinaryUrl(src: string): boolean {
  return Boolean(src) && src.includes("res.cloudinary.com") && src.includes("/upload/");
}

/**
 * Injects Cloudinary f_auto,q_auto (and optional width/c_limit) without duplicating
 * existing transformation segments.
 */
export function buildCloudinaryUrl(
  rawUrl: string,
  options?: { width?: number; quality?: string },
): string {
  const url = normalizeImageUrl(rawUrl);
  if (!isCloudinaryUrl(url) || isGifUrl(url)) return url;

  const [prefix, rest] = url.split("/upload/");
  if (!rest) return url;

  const width = options?.width && options.width > 0 ? Math.round(options.width) : null;
  const quality = options?.quality || "q_auto";
  const segments = rest.split("/");
  const firstSeg = segments[0] || "";

  // Check if first segment is already a Cloudinary transformation (not v12345 version or folder)
  const isTransformSeg =
    !firstSeg.startsWith("v") &&
    (firstSeg.includes("_") || firstSeg.includes(",")) &&
    !/^\d+$/.test(firstSeg);

  if (isTransformSeg) {
    const parts = firstSeg.split(",").filter(Boolean);
    if (!parts.some((p) => p.startsWith("f_"))) parts.unshift("f_auto");
    if (!parts.some((p) => p.startsWith("q_"))) parts.push(quality);
    if (width && !parts.some((p) => p.startsWith("w_"))) {
      parts.push(`w_${width}`, "c_limit");
    }
    segments[0] = parts.join(",");
    return `${prefix}/upload/${segments.join("/")}`;
  }

  const transforms = ["f_auto", quality];
  if (width) {
    transforms.push(`w_${width}`, "c_limit");
  }
  return `${prefix}/upload/${transforms.join(",")}/${rest}`;
}

export function buildCloudinarySrcSet(
  rawUrl: string,
  widths: number[] = [400, 800, 1200, 1600],
): string | undefined {
  const url = normalizeImageUrl(rawUrl);
  if (!isCloudinaryUrl(url) || isGifUrl(url)) return undefined;
  return widths
    .map((w) => `${buildCloudinaryUrl(url, { width: w })} ${w}w`)
    .join(", ");
}

export function appendRetryQuery(url: string, attempt: number): string {
  if (!url || url.startsWith("data:") || url.startsWith("blob:")) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}_rsr=${attempt}`;
}
