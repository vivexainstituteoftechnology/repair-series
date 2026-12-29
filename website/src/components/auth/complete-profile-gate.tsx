"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { WelcomeNameModal } from "@/components/auth/welcome-name-modal";

const PROFILE_NAME_CACHE_PREFIX = "rs_profile_name_done_";

function hasCachedProfileName(uid: string): boolean {
  if (typeof window === "undefined" || !uid) return false;
  try {
    const val = String(localStorage.getItem(`${PROFILE_NAME_CACHE_PREFIX}${uid}`) || "").trim();
    return val.length >= 2 && val !== "Customer";
  } catch {
    return false;
  }
}

export function isValidCustomerName(raw: unknown): boolean {
  const s = String(raw || "").trim();
  return s.length >= 2 && s.toLowerCase() !== "customer";
}

export function isCustomerProfileIncomplete(
  customer: Record<string, unknown> | null | undefined,
  authDisplayName?: string | null,
  uid?: string | null,
): boolean {
  if (uid && hasCachedProfileName(uid)) return false;
  if (isValidCustomerName(authDisplayName)) return false;
  if (!customer) return false;
  if (customer.profileCompleted === true) return false;
  if (isValidCustomerName(customer.name) || isValidCustomerName(customer.displayName)) {
    return false;
  }
  if (customer.profileCompleted === false) return true;
  const rawName = String(customer.name || customer.displayName || "").trim();
  if (!rawName) return true;
  if (rawName === "Customer" && Number(customer.totalBookings ?? 0) === 0) {
    return true;
  }
  return false;
}

export function CompleteProfileGate() {
  const pathname = usePathname() || "/";
  const { user, customer, loading } = useAuth();
  const [completedUid, setCompletedUid] = useState<string | null>(null);

  if (loading || !user) return null;
  if (completedUid === user.uid) return null;
  if (pathname.startsWith("/auth")) return null;
  if (hasCachedProfileName(user.uid)) return null;

  const hasAuthName = isValidCustomerName(user.displayName);
  const incomplete =
    customer !== null
      ? isCustomerProfileIncomplete(
          customer as Record<string, unknown>,
          user.displayName,
          user.uid,
        )
      : Boolean(user.phoneNumber) && !hasAuthName;

  if (!incomplete) return null;

  return (
    <WelcomeNameModal
      open
      onCompleted={(savedName) => {
        try {
          localStorage.setItem(`${PROFILE_NAME_CACHE_PREFIX}${user.uid}`, savedName);
        } catch {
          /* ignore */
        }
        setCompletedUid(user.uid);
      }}
    />
  );
}
