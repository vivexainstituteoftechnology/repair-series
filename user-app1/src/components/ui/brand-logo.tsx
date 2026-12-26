"use client";

import { useState } from "react";
import { useBrandLogo } from "@/hooks/use-brand-logo";
import { DEFAULT_BRAND_LOGO, type BrandLogoVariant } from "@/lib/branding/logo";

type BrandLogoProps = {
  variant?: BrandLogoVariant;
  alt?: string;
  className?: string;
  priority?: boolean;
};

export function BrandLogo({
  variant = "header",
  alt = "Repair Series",
  className = "h-8 w-8 object-contain",
  priority = false,
}: BrandLogoProps) {
  const dynamicSrc = useBrandLogo(variant);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const src = failedSrc === dynamicSrc ? DEFAULT_BRAND_LOGO : dynamicSrc;

  return (
    <img
      src={src}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      decoding={priority ? "sync" : "async"}
      onError={() => {
        if (src !== DEFAULT_BRAND_LOGO) setFailedSrc(dynamicSrc);
      }}
      className={className}
    />
  );
}
