"use client";

import { useState } from "react";
import { useBrandLogo } from "@/hooks/use-brand-logo";
import type { BrandLogoVariant } from "@/lib/branding/logo";

const VARIANT_DIMS: Record<BrandLogoVariant, number> = {
  favicon: 64,
  header: 128,
  appIcon: 192,
  splash: 256,
  full: 512,
};

type BrandLogoProps = {
  variant?: BrandLogoVariant;
  alt?: string;
  className?: string;
  priority?: boolean;
  width?: number;
  height?: number;
};

/**
 * Dynamic-only brand logo component (zero static /logo.png asset).
 * Renders the Admin-uploaded Cloudinary logo; if not yet uploaded or offline
 * without cache, renders a crisp typographic "RS" monogram placeholder.
 */
export function BrandLogo({
  variant = "header",
  alt = "Repair Series",
  className = "h-8 w-8 object-contain",
  priority = false,
  width,
  height,
}: BrandLogoProps) {
  const dynamicSrc = useBrandLogo(variant);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const dim = VARIANT_DIMS[variant] || 128;

  if (!dynamicSrc || failedSrc === dynamicSrc) {
    return (
      <span
        role="img"
        aria-label={alt}
        className={`inline-flex items-center justify-center rounded-lg bg-[#C86A37]/10 text-xs font-black tracking-tight text-[#C86A37] select-none ${className}`}
      >
        RS
      </span>
    );
  }

  return (
    <img
      src={dynamicSrc}
      alt={alt}
      width={width ?? dim}
      height={height ?? dim}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding={priority ? "sync" : "async"}
      onError={() => setFailedSrc(dynamicSrc)}
      className={className}
    />
  );
}
