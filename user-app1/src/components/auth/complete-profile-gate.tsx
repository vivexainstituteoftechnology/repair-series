"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { WelcomeNameModal } from "@/components/auth/welcome-name-modal";

export function isCustomerProfileIncomplete(
  customer: Record<string, unknown> | null | undefined,
): boolean {
  if (!customer) return false;
  if (customer.profileCompleted === false) return true;
  const rawName = String(customer.name || "").trim();
  if (!rawName) return true;
  if (
    rawName === "Customer" &&
    Number(customer.totalBookings ?? 0) === 0 &&
    customer.profileCompleted !== true
  ) {
    return true;
  }
  return false;
}

/**
 * Automatically resumes incomplete post-OTP registration if the user dismissed
 * or restarted the app before submitting their Full Name.
 */
export function CompleteProfileGate() {
  const pathname = usePathname() || "/";
  const { user, customer, loading } = useAuth();
  const [completedLocally, setCompletedLocally] = useState(false);

  if (loading || !user || completedLocally) return null;
  if (pathname.startsWith("/auth")) return null;

  const incomplete =
    customer !== null
      ? isCustomerProfileIncomplete(customer as Record<string, unknown>)
      : Boolean(user.phoneNumber) && !String(user.displayName || "").trim();

  if (!incomplete) return null;

  return (
    <WelcomeNameModal
      open
      onCompleted={() => {
        setCompletedLocally(true);
      }}
    />
  );
}
