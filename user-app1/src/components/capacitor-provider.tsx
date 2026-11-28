"use client";

import React, { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { SplashScreen } from "@capacitor/splash-screen";
import { Keyboard } from "@capacitor/keyboard";
import { Browser } from "@capacitor/browser";

const PRODUCTION_API_ORIGIN = "https://www.repairseries.in";

export function CapacitorProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    // 1. Intercept relative fetch calls to point to production backend on mobile devices
    if (typeof window !== "undefined") {
      const origFetch = window.fetch;
      window.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
        let url =
          typeof input === "string"
            ? input
            : input instanceof URL
            ? input.toString()
            : input.url;

        // Route relative API endpoints to live production server
        if (url.startsWith("/api/")) {
          url = `${PRODUCTION_API_ORIGIN}${url}`;
          return origFetch(url, init);
        }

        return origFetch(input, init);
      };
    }

    // 2. Setup native mobile features if running on Android/iOS via Capacitor
    if (Capacitor.isNativePlatform()) {
      // Configure Status Bar: do not overlay WebView on Android so native status bar is never obscured
      StatusBar.setOverlays({ overlay: false }).catch(() => {});
      StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
      StatusBar.setBackgroundColor({ color: "#FFFFFF" }).catch(() => {});

      // Auto-hide native splash screen after hydration
      SplashScreen.hide({ fadeOutDuration: 300 }).catch(() => {});

      // Native Android hardware back-button listener
      const backListener = CapApp.addListener("backButton", ({ canGoBack }) => {
        if (canGoBack && window.location.pathname !== "/" && window.location.pathname !== "") {
          window.history.back();
        } else {
          CapApp.exitApp();
        }
      });

      // Configure keyboard behavior
      Keyboard.setAccessoryBarVisible({ isVisible: true }).catch(() => {});

      return () => {
        backListener.then((sub) => sub.remove()).catch(() => {});
      };
    }
  }, []);

  return <>{children}</>;
}
