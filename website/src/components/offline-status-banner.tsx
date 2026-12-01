"use client";

import { useEffect, useState } from "react";
import { WifiOff, Wifi } from "lucide-react";

export function OfflineStatusBanner() {
  const [isOffline, setIsOffline] = useState(false);
  const [justReconnected, setJustReconnected] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    const initTimer = setTimeout(() => {
      setIsOffline(navigator.onLine === false);
    }, 0);

    const handleOffline = () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      setJustReconnected(false);
      setIsOffline(true);
    };

    const handleOnline = () => {
      setIsOffline(false);
      setJustReconnected(true);
      reconnectTimer = setTimeout(() => setJustReconnected(false), 3200);
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      clearTimeout(initTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  if (!isOffline && !justReconnected) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-20 sm:bottom-5 z-50 flex justify-center px-4"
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
