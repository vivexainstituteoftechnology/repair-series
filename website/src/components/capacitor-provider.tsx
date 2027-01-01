"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, X } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { SplashScreen } from "@capacitor/splash-screen";
import { Keyboard } from "@capacitor/keyboard";
import { nativeSafeFetch } from "@/lib/capacitor-api";
import { closeTopOverlay } from "@/lib/navigation/overlay-stack";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { getDb } from "@/lib/firebase/firestore";
import { syncCustomerLauncherIcon } from "@/lib/branding/launcher-icon";
import {
  initializeNativePushListeners,
  setPushNavigationHandler,
  type ForegroundPushDetail,
} from "@/lib/notifications/push-client";

/**
 * Native Capacitor bridge provider mounted in root AppProviders.
 * Strictly guarded behind Capacitor.isNativePlatform() — desktop and mobile
 * web browsers see zero behavioral or visual changes.
 */
export function CapacitorProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [foregroundToast, setForegroundToast] = useState<ForegroundPushDetail | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return;
    setPushNavigationHandler((href) => {
      if (/^https?:\/\//i.test(href)) {
        window.open(href, "_blank", "noopener,noreferrer");
        return;
      }
      router.push(href);
    });
    return () => {
      setPushNavigationHandler(null);
    };
  }, [router]);

  useEffect(() => {
    if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return;
    const onForegroundPush = (ev: Event) => {
      const detail = (ev as CustomEvent<ForegroundPushDetail>).detail;
      if (!detail) return;
      setForegroundToast(detail);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        setForegroundToast(null);
      }, 6500);
    };
    window.addEventListener("rs-push-foreground", onForegroundPush);
    return () => {
      window.removeEventListener("rs-push-foreground", onForegroundPush);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return;

    // Intercept relative /api/* fetch calls on native and route cleanly via CapacitorHttp
    const origFetch = window.fetch.bind(window);
    window.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;

      if (url.startsWith("/api/") || /^https?:\/\/([^/]+\.)?repairseries\.in\/api\//i.test(url)) {
        return nativeSafeFetch(input, init, origFetch);
      }
      return origFetch(input, init);
    };

    let backHandle: { remove: () => Promise<void> } | null = null;

    // Light background -> Style.Light renders crisp dark status-bar clock/battery icons
    StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
    StatusBar.setStyle({ style: Style.Light }).catch(() => {});
    StatusBar.setBackgroundColor({ color: "#FFFFFF" }).catch(() => {});

    SplashScreen.hide({ fadeOutDuration: 100 }).catch(() => {});

    void initializeNativePushListeners();

    // Sync Admin-controlled dynamic launcher icon on native Android launch & resume (skips if unchanged)
    let unsubLauncherIcon: (() => void) | null = null;
    let resumeHandle: { remove: () => Promise<void> } | null = null;
    let disposed = false;
    const db = getDb();
    if (db) {
      const appDocRef = doc(db, "settings", "app");
      unsubLauncherIcon = onSnapshot(
        appDocRef,
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data() as {
            launcherIcons?: { customer?: string };
          };
          void syncCustomerLauncherIcon(data?.launcherIcons?.customer ?? "default");
        },
        () => {},
      );

      CapApp.addListener("appStateChange", ({ isActive }) => {
        if (!isActive) return;
        void getDoc(appDocRef)
          .then((snap) => {
            if (!snap.exists()) return;
            const data = snap.data() as { launcherIcons?: { customer?: string } };
            void syncCustomerLauncherIcon(data?.launcherIcons?.customer ?? "default");
          })
          .catch(() => {});
      })
        .then((handle) => {
          if (disposed) {
            void handle.remove().catch(() => {});
          } else {
            resumeHandle = handle;
          }
        })
        .catch(() => {});
    }

    CapApp.addListener("backButton", ({ canGoBack }) => {
      if (closeTopOverlay()) {
        return;
      }
      const path = (window.location.pathname || "/").replace(/\/+$/, "") || "/";
      if (canGoBack && path !== "/" && path !== "/auth") {
        window.history.back();
      } else {
        CapApp.exitApp();
      }
    })
      .then((handle) => {
        if (disposed) {
          void handle.remove().catch(() => {});
        } else {
          backHandle = handle;
        }
      })
      .catch(() => {});

    Keyboard.setAccessoryBarVisible({ isVisible: true }).catch(() => {});

    return () => {
      disposed = true;
      window.fetch = origFetch;
      backHandle?.remove().catch(() => {});
      resumeHandle?.remove().catch(() => {});
      unsubLauncherIcon?.();
    };
  }, []);

  return (
    <>
      {foregroundToast ? (
        <div
          className="fixed inset-x-3 top-3 z-[10000] mx-auto max-w-md rounded-2xl border border-orange-200 bg-white/95 p-3.5 shadow-xl backdrop-blur-md"
        >
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF7ED] text-[#C86A37]">
              <Bell className="size-4" />
            </div>
            <button
              type="button"
              className="min-w-0 flex-1 text-left"
              onClick={() => {
                const href = foregroundToast.href;
                setForegroundToast(null);
                if (/^https?:\/\//i.test(href)) {
                  window.open(href, "_blank", "noopener,noreferrer");
                  return;
                }
                router.push(href);
              }}
            >
              <div className="truncate text-sm font-bold text-[#0a0f1c]">
                {foregroundToast.title}
              </div>
              <div className="mt-0.5 line-clamp-2 text-xs text-[#64748b]">
                {foregroundToast.body}
              </div>
              <div className="mt-1 text-[11px] font-bold text-[#C86A37]">
                Tap to open booking &rarr;
              </div>
            </button>
            <button
              type="button"
              onClick={() => setForegroundToast(null)}
              className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Dismiss notification"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
      ) : null}
      {children}
    </>
  );
}
