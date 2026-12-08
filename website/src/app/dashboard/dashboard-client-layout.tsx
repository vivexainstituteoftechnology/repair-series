"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Container } from "@/components/container";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { useAuth } from "@/hooks/use-auth";

export default function DashboardClientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading, isBlocked } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/auth");
    }
  }, [loading, user, router]);

  if (loading) {
    return (
      <Container className="py-12">
        <div className="h-64 animate-pulse rounded-[24px] bg-muted/50" />
      </Container>
    );
  }

  if (!user) return null;

  if (isBlocked) {
    return (
      <Container className="py-12">
        <div className="mx-auto max-w-lg rounded-[24px] border border-red-200 bg-red-50 p-8 text-center">
          <h1 className="text-xl font-bold text-red-900">Account blocked</h1>
          <p className="mt-3 text-sm text-red-700">
            Your account has been temporarily blocked. Please contact support.
          </p>
          <Link
            href="/contact"
            className="mt-6 inline-block text-sm font-semibold text-[#C86A37] hover:text-[#A85028] underline"
          >
            Contact support
          </Link>
        </div>
      </Container>
    );
  }

  const cleanPath = (pathname || "").replace(/\/+$/, "") || "/";
  const hideDashboardNav =
    cleanPath === "/dashboard/profile" ||
    cleanPath === "/dashboard/bookings" ||
    cleanPath.startsWith("/dashboard/bookings/");

  if (hideDashboardNav) {
    return (
      <div className="min-h-[calc(100vh-140px)]">
        {cleanPath === "/dashboard/profile" ? (
          children
        ) : (
          <Container className="max-w-5xl py-5 md:py-8">{children}</Container>
        )}
      </div>
    );
  }

  return (
    <Container className="py-10">
      <div className="flex flex-col gap-8 lg:flex-row">
        <DashboardNav />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </Container>
  );
}
