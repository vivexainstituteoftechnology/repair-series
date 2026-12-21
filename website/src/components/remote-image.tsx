"use client";

import React, { useMemo, useState } from "react";
import type { ImageProps } from "next/image";
import {
  appendRetryQuery,
  buildCloudinarySrcSet,
  buildCloudinaryUrl,
  normalizeImageUrl,
} from "@/lib/media/imageUrl";

const MAX_RETRIES = 2;

export const INLINE_IMAGE_FALLBACK =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 90'%3E%3Crect width='120' height='90' fill='%23f1f5f9'/%3E%3Cpath d='M36 62l14-16 11 12 9-10 14 14H36z' fill='%23cbd5e1'/%3E%3Ccircle cx='46' cy='34' r='6' fill='%23cbd5e1'/%3E%3C/svg%3E";

export type RemoteImageProps = Omit<ImageProps, "src"> & {
  src?: ImageProps["src"] | null;
  fallbackSrc?: string;
  componentName?: string;
  disableSkeleton?: boolean;
};

/**
 * Resilient cross-platform image component for both Next.js Web and Capacitor Android/iOS:
 * - Normalizes http:// -> https:// and injects Cloudinary f_auto,q_auto + responsive srcSet
 * - Displays a lightweight skeleton while loading
 * - Retries transient network errors up to 2 times before showing a clean fallback
 * - Logs failed image URLs in development without exposing credentials
 */
export function RemoteImage({
  src,
  alt,
  className = "",
  fill,
  width,
  height,
  sizes,
  priority,
  unoptimized: _unoptimized,
  style,
  loading,
  fallbackSrc,
  componentName,
  disableSkeleton = false,
  onError,
  onLoad,
  ...rest
}: RemoteImageProps) {
  const rawUrl = typeof src === "string" ? src : "";
  const normalized = useMemo(() => normalizeImageUrl(rawUrl), [rawUrl]);
  const [prevNormalized, setPrevNormalized] = useState(normalized);
  const [retryCount, setRetryCount] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [permanentlyFailed, setPermanentlyFailed] = useState(!normalized);

  if (prevNormalized !== normalized) {
    setPrevNormalized(normalized);
    setRetryCount(0);
    setLoaded(false);
    setPermanentlyFailed(!normalized);
  }

  const activeSrc = useMemo(() => {
    if (permanentlyFailed || !normalized) {
      return normalizeImageUrl(fallbackSrc) || INLINE_IMAGE_FALLBACK;
    }
    const base = buildCloudinaryUrl(normalized);
    return retryCount > 0 ? appendRetryQuery(base, retryCount) : base;
  }, [permanentlyFailed, normalized, fallbackSrc, retryCount]);

  const srcSet = useMemo(() => {
    if (permanentlyFailed || !normalized || retryCount > 0) return undefined;
    return buildCloudinarySrcSet(normalized);
  }, [permanentlyFailed, normalized, retryCount]);

  const handleError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    if (permanentlyFailed) return;
    if (retryCount < MAX_RETRIES && normalized) {
      const nextAttempt = retryCount + 1;
      if (process.env.NODE_ENV !== "production") {
        console.warn("[RemoteImage] Retrying image load", {
          url: normalized,
          attempt: nextAttempt,
          component: componentName || "RemoteImage",
          platform: typeof window !== "undefined" && (window as { Capacitor?: unknown }).Capacitor ? "native" : "web",
        });
      }
      setTimeout(() => {
        setRetryCount(nextAttempt);
      }, 350 * nextAttempt);
      return;
    }

    if (process.env.NODE_ENV !== "production") {
      console.warn("[RemoteImage] Image failed after retries", {
        url: normalized || rawUrl,
        component: componentName || "RemoteImage",
        platform: typeof window !== "undefined" && (window as { Capacitor?: unknown }).Capacitor ? "native" : "web",
      });
    }
    setPermanentlyFailed(true);
    setLoaded(true);
    onError?.(e);
  };

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    setLoaded(true);
    onLoad?.(e);
  };

  const fillStyle: React.CSSProperties | undefined = fill
    ? {
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        objectFit: "cover",
        ...style,
      }
    : style;

  const imgClassName = `${className} ${
    !disableSkeleton && !loaded ? "bg-slate-200/70 animate-pulse" : ""
  }`.trim();

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={activeSrc}
      srcSet={srcSet}
      sizes={srcSet ? sizes || "(max-width: 768px) 100vw, 50vw" : undefined}
      alt={alt || ""}
      width={fill ? undefined : width}
      height={fill ? undefined : height}
      loading={priority ? "eager" : loading || "lazy"}
      decoding={priority ? "sync" : "async"}
      fetchPriority={priority ? "high" : undefined}
      className={imgClassName}
      style={fillStyle}
      onError={handleError}
      onLoad={handleLoad}
      {...(rest as React.ImgHTMLAttributes<HTMLImageElement>)}
    />
  );
}
