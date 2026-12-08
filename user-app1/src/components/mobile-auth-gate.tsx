"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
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
 * Enforces mandatory login before the Home screen in the Customer Mobile App (`user-app1`).
 * Sequence: Splash Screen -> Skeleton Loading -> Login Screen (if logged out) OR Home Screen (if signed in).
 * Never displays the homepage briefly prior to resolving auth state.
 */
export function MobileAuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { user, loading } = useAuth();
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const isPending =
      document.documentElement.getAttribute("data-rs-boot") === "splash" &&
      !sessionStorage.getItem("rs_splash_shown");
    if (!isPending) {
      setSplashDone(true);
      return;
    }

    const onDone = () => setSplashDone(true);
    window.addEventListener("rs-splash-finished", onDone);
    const safety = window.setTimeout(() => setSplashDone(true), 3200);
    return () => {
      window.removeEventListener("rs-splash-finished", onDone);
      clearTimeout(safety);
    };
  }, []);

  const publicRoute = isPublicPath(pathname);

  useEffect(() => {
    if (!splashDone || loading) return;
    if (!user && !publicRoute) {
      router.replace("/auth");
    } else if (user && (pathname === "/auth" || pathname === "/auth/")) {
      router.replace("/");
    }
  }, [loading, pathname, publicRoute, router, splashDone, user]);

  // While splash or auth check is running on a protected route, show Skeleton (hidden underneath Splash until Splash exits)
  if (!splashDone || loading) {
    return <MobileBootSkeleton />;
  }

  // Logged-out user accessing a protected route: hold Skeleton while redirecting cleanly to /auth
  if (!user && !publicRoute) {
    return <MobileBootSkeleton />;
  }

  return <>{children}</>;
}
