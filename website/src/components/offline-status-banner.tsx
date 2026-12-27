"use client";

import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Network } from "@capacitor/network";
import { WifiOff, Wifi } from "lucide-react";

export function OfflineStatusBanner() {
  const [isOffline, setIsOffline] = useState(false);
  const [justReconnected, setJustReconnected] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let removeCapListener: (() => void) | null = null;

    const applyStatus = (connected: boolean, notifyReconnect = true) => {
      if (!connected) {
        if (reconnectTimer) clearTimeout(reconnectTimer);
        setJustReconnected(false);
        setIsOffline(true);
      } else {
        setIsOffline((wasOffline) => {
          if (wasOffline && notifyReconnect) {
            setJustReconnected(true);
            reconnectTimer = setTimeout(() => setJustReconnected(false), 3200);
          }
          return false;
        });
      }
    };

    const initTimer = setTimeout(() => {
      applyStatus(navigator.onLine !== false, false);
    }, 0);

    const onOffline = () => applyStatus(false);
    const onOnline = () => applyStatus(true);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);

    if (Capacitor.isNativePlatform()) {
      void Network.getStatus()
        .then((status) => applyStatus(status.connected, false))
        .catch(() => {});

      void Network.addListener("networkStatusChange", (status) => {
        applyStatus(status.connected);
      })
        .then((handle) => {
          removeCapListener = () => {
            void handle.remove();
          };
        })
        .catch(() => {});
    }

    return () => {
      clearTimeout(initTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      removeCapListener?.();
    };
  }, []);

  if (!isOffline && !justReconnected) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-20 sm:bottom-5 z-[10000] flex justify-center px-4"
    >
      <div
        className={`pointer-events-auto inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-lg backdrop-blur-md border transition-all ${
          isOffline
            ? "bg-slate-900/95 text-white border-amber-500/40"
            : "bg-emerald-700/95 text-white border-emerald-400/40"
        }`}
      >
        {isOffline ? (
          <>
            <WifiOff className="size-3.5 text-amber-400 shrink-0" />
            <span>Offline mode — showing saved services. Internet needed to book.</span>
          </>
        ) : (
          <>
            <Wifi className="size-3.5 text-emerald-200 shrink-0" />
            <span>Back online</span>
          </>
        )}
      </div>
    </div>
  );
}
