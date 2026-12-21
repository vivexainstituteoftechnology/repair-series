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

export function normalizeNativeImageUrl(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s) return "";
  if (s.startsWith("data:") || s.startsWith("file://") || s.startsWith("content://")) {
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
  return "";
}

export function optimizeNativeCloudinaryUrl(
  rawUrl: string,
  width = 800,
): string {
  const url = normalizeNativeImageUrl(rawUrl);
  if (!url || !url.includes("res.cloudinary.com") || !url.includes("/upload/")) {
    return url;
  }
  if (isGifUrl(url)) return url;

  const [prefix, rest] = url.split("/upload/");
  if (!rest) return url;

  const segments = rest.split("/");
  const firstSeg = segments[0] || "";
  const isTransformSeg =
    !firstSeg.startsWith("v") &&
    (firstSeg.includes("_") || firstSeg.includes(",")) &&
    !/^\d+$/.test(firstSeg);

  const w = Math.max(120, Math.round(width));
  if (isTransformSeg) {
    const parts = firstSeg.split(",").filter(Boolean);
    if (!parts.some((p) => p.startsWith("f_"))) parts.unshift("f_auto");
    if (!parts.some((p) => p.startsWith("q_"))) parts.push("q_auto");
    if (!parts.some((p) => p.startsWith("w_"))) parts.push(`w_${w}`, "c_limit");
    segments[0] = parts.join(",");
    return `${prefix}/upload/${segments.join("/")}`;
  }

  return `${prefix}/upload/f_auto,q_auto,w_${w},c_limit/${rest}`;
}

export function appendNativeRetryQuery(url: string, attempt: number): string {
  if (!url || url.startsWith("data:") || url.startsWith("file://") || url.startsWith("content://")) {
    return url;
  }
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}_rsr=${attempt}`;
}
