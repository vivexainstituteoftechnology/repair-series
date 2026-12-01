"use client";

import React, { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { SplashScreen } from "@capacitor/splash-screen";
import { Keyboard } from "@capacitor/keyboard";
import { nativeSafeFetch } from "@/lib/capacitor-api";

export function CapacitorProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    // 1. Intercept relative /api/* fetch calls on mobile and route cleanly via CapacitorHttp on native
    let origFetch: typeof fetch | null = null;
    if (typeof window !== "undefined") {
      origFetch = window.fetch.bind(window);
      const baseFetch = origFetch;
      window.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
        const url =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;

        if (url.startsWith("/api/") || url.includes("repairseries.in/api/")) {
          return nativeSafeFetch(input, init, baseFetch);
        }
        return baseFetch(input, init);
      };
    }

    // 2. Setup native mobile features if running on Android/iOS via Capacitor
    let backHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
      StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
      StatusBar.setBackgroundColor({ color: "#FFFFFF" }).catch(() => {});

      SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => {});

      CapApp.addListener("backButton", ({ canGoBack }) => {
        if (
          canGoBack &&
          window.location.pathname !== "/" &&
          window.location.pathname !== "" &&
          window.location.pathname !== "/auth/" &&
          window.location.pathname !== "/auth"
        ) {
          window.history.back();
        } else {
          CapApp.exitApp();
        }
      })
        .then((handle) => {
          backHandle = handle;
        })
        .catch(() => {});

      Keyboard.setAccessoryBarVisible({ isVisible: true }).catch(() => {});
    }

    return () => {
      if (origFetch && typeof window !== "undefined") {
        window.fetch = origFetch;
      }
      backHandle?.remove().catch(() => {});
    };
  }, []);

  return <>{children}</>;
}
