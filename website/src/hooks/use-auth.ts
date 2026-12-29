"use client";

import { onAuthStateChanged, type User } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Capacitor } from "@capacitor/core";
import { getAuthClient } from "@/lib/firebase/auth";
import { syncNativeSessionToWeb } from "@/lib/firebase/auth-phone";
import { ensureNativePushRegistered } from "@/lib/notifications/push-client";
import {
  type CustomerDoc,
  isCustomerBlocked,
} from "@/lib/firebase/customer";
import { getDb } from "@/lib/firebase/firestore";

const subscribeNoop = () => () => {};

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [customer, setCustomer] = useState<CustomerDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const hasAuthClient = useSyncExternalStore(
    subscribeNoop,
    () => Boolean(getAuthClient()),
    () => true,
  );

  useEffect(() => {
    const auth = getAuthClient();
    if (!auth) {
      return;
    }

    let customerUnsub: (() => void) | undefined;
    let cancelled = false;
    let triedNativeSync = false;

    const onProfileUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ uid?: string; name?: string }>).detail;
      if (!detail?.uid || !detail?.name) return;
      setCustomer((prev) => {
        if (!prev && auth.currentUser?.uid !== detail.uid) return prev;
        if (prev && prev.id && prev.id !== detail.uid) return prev;
        return {
          ...(prev || { id: detail.uid }),
          name: detail.name,
          displayName: detail.name,
          profileCompleted: true,
        } as CustomerDoc;
      });
    };
    window.addEventListener("rs-customer-profile-updated", onProfileUpdated);

    const authUnsub = onAuthStateChanged(auth, async (u) => {
      if (cancelled) return;

      if (!u && !triedNativeSync && typeof window !== "undefined" && Capacitor.isNativePlatform()) {
        triedNativeSync = true;
        const restored = await syncNativeSessionToWeb();
        if (cancelled) return;
        if (restored && auth.currentUser) {
          return;
        }
      }

      setUser(u);
      customerUnsub?.();

      if (!u) {
        setCustomer(null);
        setLoading(false);
        return;
      }

      // Keep loading=true until the new user's Firestore customer doc resolves
      setLoading(true);

      if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
        void ensureNativePushRegistered(u.uid);
      }

      const db = getDb();
      if (!db) {
        setLoading(false);
        return;
      }

      customerUnsub = onSnapshot(
        doc(db, "customers", u.uid),
        (snap) => {
          if (cancelled) return;
          setCustomer(
            snap.exists()
              ? ({ id: snap.id, ...(snap.data() as Record<string, unknown>) } as CustomerDoc)
              : null,
          );
          setLoading(false);
        },
        () => {
          if (cancelled) return;
          setCustomer(null);
          setLoading(false);
        },
      );
    });

    return () => {
      cancelled = true;
      window.removeEventListener("rs-customer-profile-updated", onProfileUpdated);
      authUnsub();
      customerUnsub?.();
    };
  }, []);

  return {
    user,
    customer,
    loading: hasAuthClient && loading,
    isBlocked: isCustomerBlocked(customer),
  };
}
