/**
 * Shared dynamic brand logo URL helpers using Cloudinary automatic transforms.
 * Single 512x512 PNG uploaded via Admin Panel derives every optimized size:
 * - favicon: 64x64
 * - header: 128x128
 * - appIcon: 192x192
 * - splash: 256x256
 * - full: 512x512
 */
export const DEFAULT_BRAND_LOGO = "/logo.png";

export type BrandLogoVariant = "favicon" | "header" | "appIcon" | "splash" | "full";

const VARIANT_WIDTHS: Record<BrandLogoVariant, number> = {
  favicon: 64,
  header: 128,
  appIcon: 192,
  splash: 256,
  full: 512,
};

export function getOptimizedLogoUrl(
  rawUrl: string | null | undefined,
  variant: BrandLogoVariant = "header",
  updatedAt?: string | number | null,
): string {
  const base = String(rawUrl || "").trim();
  if (!base) return DEFAULT_BRAND_LOGO;

  // Apply Cloudinary sizing + format/quality transforms when hosted on Cloudinary
  if (base.includes("res.cloudinary.com/") && base.includes("/image/upload/")) {
    const w = VARIANT_WIDTHS[variant] || 128;
    const transform = `f_auto,q_auto,c_fit,w_${w},h_${w}`;
    const injected = base.includes(`/image/upload/${transform}/`)
      ? base
      : base.replace("/image/upload/", `/image/upload/${transform}/`);
    if (updatedAt) {
      const sep = injected.includes("?") ? "&" : "?";
      return `${injected}${sep}v=${encodeURIComponent(String(updatedAt))}`;
    }
    return injected;
  }

  return base;
}

export function getCloudinaryImageUrl(
  rawUrl: string | null | undefined,
  opts: { width?: number; quality?: string } = {},
): string {
  const base = String(rawUrl || "").trim();
  if (!base) return "";
  if (
    base.includes("res.cloudinary.com/") &&
    base.includes("/image/upload/") &&
    !/\/image\/upload\/[^/]*f_auto/.test(base)
  ) {
    const q = opts.quality || "auto";
    const parts = ["f_auto", `q_${q}`];
    if (opts.width && Number.isFinite(opts.width) && opts.width > 0) {
      parts.push(`w_${Math.round(opts.width)}`, "c_limit");
    }
    return base.replace("/image/upload/", `/image/upload/${parts.join(",")}/`);
  }
  return base;
}
