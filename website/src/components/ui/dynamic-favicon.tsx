"use client";

import { useEffect } from "react";
import { useBrandLogo } from "@/hooks/use-brand-logo";

function setLinkTag(rel: string, href: string, type?: string) {
  let link = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!link) {
    link = document.createElement("link");
    link.rel = rel;
    document.head.appendChild(link);
  }
  if (type) link.type = type;
  link.href = href;
}

/**
 * Dynamically updates browser favicon & apple-touch-icon from the
 * Admin-uploaded 512x512 customer brand logo (`settings/app.logos.customer`).
 */
export function DynamicFavicon() {
  const logoUrl = useBrandLogo("favicon");

  useEffect(() => {
    if (!logoUrl || typeof document === "undefined") return;
    // Prefer crisp PNG pad transform for browser favicons when hosted on Cloudinary
    const faviconUrl = logoUrl.includes("/image/upload/")
      ? logoUrl.replace(/f_auto,q_auto,c_fit,w_64,h_64/, "f_png,q_auto,c_pad,w_64,h_64")
      : logoUrl;
    setLinkTag("icon", faviconUrl, "image/png");
    setLinkTag("shortcut icon", faviconUrl, "image/png");
    setLinkTag("apple-touch-icon", faviconUrl);
  }, [logoUrl]);

  return null;
}
