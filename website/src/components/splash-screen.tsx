"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { BrandLogo } from "@/components/ui/brand-logo";
import { reverseGeocode } from "@/lib/geocode";
import { dispatchLocationChanged } from "@/lib/location/events";
import {
  isStoredLocationFresh,
  loadStoredUserLocation,
  saveStoredUserLocation,
} from "@/lib/location/user-location";

type SplashStage = "bg" | "logo" | "brand" | "tagline" | "exit";

const CRAWLER_RE =
  /bot|googlebot|crawler|spider|robot|crawling|lighthouse|inspection/i;

function clearBootAttr() {
  if (typeof document !== "undefined") {
    document.documentElement.removeAttribute("data-rs-boot");
  }
}

export function SplashScreen() {
  const pathname = usePathname() || "/";

  const [visible, setVisible] = useState(false);
  const [stage, setStage] = useState<SplashStage>("bg");
  const [fadeOut, setFadeOut] = useState(false);
  const finishedRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let cancelled = false;
    const timers: number[] = [];

    const scheduleTimer = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        if (!cancelled) fn();
      }, ms);
      timers.push(id);
      return id;
    };

    const finishImmediately = () => {
      clearBootAttr();
      setVisible(false);
      window.dispatchEvent(new Event("rs-splash-finished"));
    };

    const raf = window.requestAnimationFrame(() => {
      if (cancelled) return;

      if (typeof navigator !== "undefined" && CRAWLER_RE.test(navigator.userAgent)) {
        finishImmediately();
        return;
      }

      if (
        pathname.startsWith("/service-areas") ||
        pathname.startsWith("/wall-panel") ||
        pathname.startsWith("/dev")
      ) {
        finishImmediately();
        return;
      }

      try {
        if (sessionStorage.getItem("rs_splash_shown")) {
          finishImmediately();
          return;
        }
      } catch {
        /* ignore */
      }

      const reducedMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      setVisible(true);
      setStage("bg");

      const cached = loadStoredUserLocation();
      if ((!cached || !isStoredLocationFresh(cached)) && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            const { latitude, longitude } = pos.coords;
            const prev = loadStoredUserLocation();
            try {
              const parsed = (await Promise.race([
                reverseGeocode(latitude, longitude),
                new Promise<null>((_, rej) => setTimeout(() => rej(new Error("timeout")), 4000)),
              ])) as {
                street?: string;
                area?: string;
                city?: string;
                state?: string;
                pincode?: string;
                fullAddress?: string;
              } | null;
              const shortLabel = [parsed?.area, parsed?.city].filter(Boolean).join(", ");
              const readable = shortLabel || parsed?.fullAddress || "";
              if (readable) {
                saveStoredUserLocation({
                  lat: latitude,
                  lng: longitude,
                  label: readable,
                  address: parsed?.fullAddress || readable,
                  city: parsed?.city || "",
                  state: parsed?.state || "",
                  pincode: parsed?.pincode || "",
                  street: parsed?.street || "",
                  area: parsed?.area || "",
                  cachedAt: Date.now(),
                });
                dispatchLocationChanged();
              } else if (!prev) {
                saveStoredUserLocation({
                  lat: latitude,
                  lng: longitude,
                  label: "",
                  cachedAt: Date.now(),
                });
              }
            } catch {
              // Never overwrite a valid saved location label with a placeholder
              if (!prev) {
                saveStoredUserLocation({
                  lat: latitude,
                  lng: longitude,
                  label: "",
                  cachedAt: Date.now(),
                });
              }
            }
          },
          () => {
            /* keep existing saved location; show "Select location" if none */
          },
          { enableHighAccuracy: false, timeout: 4000 },
        );
      }

      const triggerExit = () => {
        if (finishedRef.current || cancelled) return;
        finishedRef.current = true;
        setStage("exit");
        clearBootAttr();
        try {
          sessionStorage.setItem("rs_splash_shown", "1");
        } catch {
          /* ignore */
        }
        window.dispatchEvent(new Event("rs-splash-finished"));
        setFadeOut(true);
        scheduleTimer(() => {
          setVisible(false);
        }, reducedMotion ? 150 : 420);
      };

      if (reducedMotion) {
        setStage("tagline");
        scheduleTimer(triggerExit, 600);
        return;
      }

      scheduleTimer(() => setStage("logo"), 120);
      scheduleTimer(() => setStage("brand"), 520);
      scheduleTimer(() => setStage("tagline"), 920);
      scheduleTimer(triggerExit, 2250);
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [pathname]);

  if (!visible) return null;

  const showLogo = stage === "logo" || stage === "brand" || stage === "tagline" || stage === "exit";
  const showBrand = stage === "brand" || stage === "tagline" || stage === "exit";
  const showTagline = stage === "tagline" || stage === "exit";

  return (
    <div
      id="rs-splash-screen"
      suppressHydrationWarning
      aria-label="Repair Series loading screen"
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-hidden select-none transition-opacity duration-400 ease-out ${
        fadeOut ? "opacity-0 pointer-events-none" : "opacity-100 pointer-events-auto"
      }`}
      style={{
        background:
          "linear-gradient(150deg, #C45508 0%, #9A4206 58%, #7C3304 100%)",
      }}
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute -top-28 -left-24 size-80 rounded-full blur-3xl opacity-35"
          style={{ background: "#E08A4C" }}
        />
        <div
          className="absolute -bottom-32 -right-24 size-96 rounded-full blur-3xl opacity-25"
          style={{ background: "#FDE7DD" }}
        />
        <div
          className="absolute inset-0 opacity-20"
          style={{
            background:
              "radial-gradient(circle at 50% 42%, #FDE7DD 0%, transparent 62%)",
          }}
        />
      </div>

      <div className="relative z-10 flex max-w-xs flex-col items-center px-6 text-center">
        <div
          className={`mb-5 flex size-24 items-center justify-center rounded-[26px] border border-white/30 bg-[#F8F6F4] p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.28)] transition-all duration-500 ease-out ${
            showLogo
              ? "opacity-100 scale-100 translate-y-0"
              : "opacity-0 scale-90 translate-y-3"
          }`}
        >
          <BrandLogo
            variant="splash"
            alt="Repair Series"
            priority
            width={68}
            height={68}
            className="size-full object-contain"
          />
        </div>

        <div
          className={`transition-all duration-500 ease-out ${
            showBrand
              ? "opacity-100 translate-y-0"
              : "opacity-0 translate-y-2.5"
          }`}
        >
          <p className="text-3xl font-extrabold tracking-tight text-white">
            Repair <span className="text-[#FDE7DD]">Series</span>
          </p>
        </div>

        <p
          className={`mt-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#FDE7DD]/90 transition-all duration-500 ease-out ${
            showTagline
              ? "opacity-100 translate-y-0"
              : "opacity-0 translate-y-2"
          }`}
        >
          Doorstep Care &amp; Certified Repairs
        </p>

        <div
          className={`mt-9 h-1 w-36 overflow-hidden rounded-full bg-white/20 transition-opacity duration-300 ${
            showTagline ? "opacity-100" : "opacity-0"
          }`}
        >
          <div
            className="h-full w-1/2 rounded-full bg-[#FDE7DD]"
            style={{
              animation: "rsSplashSweep 1.15s ease-in-out infinite",
            }}
          />
        </div>
      </div>

      <style jsx>{`
        @keyframes rsSplashSweep {
          0% {
            transform: translateX(-110%);
          }
          100% {
            transform: translateX(220%);
          }
        }
      `}</style>
    </div>
  );
}
