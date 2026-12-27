"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { useAuth } from "@/hooks/use-auth";
import { SkeletonHeroMarketplace, SkeletonSection } from "@/components/ui/skeleton";

const MOBILE_PUBLIC_PATHS = [
  "/auth",
  "/auth/forgot-password",
  "/about",
  "/privacy-policy",
  "/terms",
  "/refund",
  "/delete-account",
];

const subscribeNoop = () => () => {};

function isPublicPath(pathname: string): boolean {
  return MOBILE_PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

function MobileBootSkeleton() {
  return (
    <div className="min-h-screen bg-[#F8F6F4] px-4 pt-6 pb-20 space-y-6">
      <div className="h-12 w-full rounded-2xl bg-slate-200 animate-shimmer" />
      <SkeletonHeroMarketplace />
      <SkeletonSection title="" cardCount={2} />
    </div>
  );
}

/**
 * Enforces mandatory login before Home ONLY when running inside the native
 * Capacitor Customer App. On desktop and mobile web browsers, this component
 * is a 100% pass-through so all public SEO pages remain freely accessible.
 */
export function MobileAuthGate({ children }: { children: ReactNode }) {
  const isNative = useSyncExternalStore(
    subscribeNoop,
    () => Capacitor.isNativePlatform(),
    () => false,
  );
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { user, loading } = useAuth();
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    if (!isNative || typeof window === "undefined") return;
    const isPending =
      document.documentElement.getAttribute("data-rs-boot") === "splash" &&
      !sessionStorage.getItem("rs_splash_shown");
    if (!isPending) {
      const t = window.setTimeout(() => setSplashDone(true), 0);
      return () => window.clearTimeout(t);
    }

    const onDone = () => setSplashDone(true);
    window.addEventListener("rs-splash-finished", onDone);
    const safety = window.setTimeout(() => setSplashDone(true), 3200);
    return () => {
      window.removeEventListener("rs-splash-finished", onDone);
      clearTimeout(safety);
    };
  }, [isNative]);

  const publicRoute = isPublicPath(pathname);

  useEffect(() => {
    if (!isNative || !splashDone || loading) return;
    if (!user && !publicRoute) {
      router.replace("/auth");
    } else if (user && (pathname === "/auth" || pathname === "/auth/")) {
      router.replace("/");
    }
  }, [isNative, loading, pathname, publicRoute, router, splashDone, user]);

  // Regular web browser: zero gate, zero overhead
  if (!isNative) return <>{children}</>;

  if (!splashDone || loading) {
    return <MobileBootSkeleton />;
  }
  if (!user && !publicRoute) {
    return <MobileBootSkeleton />;
  }
  return <>{children}</>;
}
