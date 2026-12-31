"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { hasOpenOverlay } from "@/lib/navigation/overlay-stack";
import { triggerLightHaptic } from "@/lib/haptics";

const PULL_THRESHOLD = 70;
const MAX_PULL = 112;
const MIN_SPIN_MS = 450;
const MAX_SPIN_MS = 2500;
const RING_RADIUS = 16;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function isEditableFocused(): boolean {
  const active = document.activeElement as HTMLElement | null;
  if (!active) return false;
  const tag = active.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    active.isContentEditable
  );
}

function hasBlockingDomOverlay(): boolean {
  if (hasOpenOverlay()) return true;
  if (document.documentElement.hasAttribute("data-rs-boot")) return true;
  return Boolean(
    document.querySelector(
      '[role="dialog"], [aria-modal="true"], [data-ptr-block="true"]',
    ),
  );
}

function isInsideScrolledContainer(target: EventTarget | null): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.dataset?.ptrIgnore === "true") return true;
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") &&
      node.scrollHeight > node.clientHeight + 2 &&
      node.scrollTop > 0
    ) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

function dampPull(rawDeltaY: number): number {
  if (rawDeltaY <= 0) return 0;
  return Math.min(MAX_PULL, (rawDeltaY * 0.48) / (1 + rawDeltaY / 380));
}

export function PullToRefresh({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pullDist, setPullDist] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const trackingRef = useRef(false);
  const axisLockedRef = useRef<"none" | "vertical" | "horizontal">("none");
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const pullDistRef = useRef(0);
  const hapticFiredRef = useRef(false);
  const refreshingRef = useRef(false);
  const resetTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    refreshingRef.current = refreshing;
  }, [refreshing]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const resetPull = () => {
      trackingRef.current = false;
      axisLockedRef.current = "none";
      hapticFiredRef.current = false;
      pullDistRef.current = 0;
      setPullDist(0);
    };

    const finishRefresh = (startedAt: number) => {
      if (safetyTimerRef.current) {
        window.clearTimeout(safetyTimerRef.current);
        safetyTimerRef.current = null;
      }
      const elapsed = Date.now() - startedAt;
      const wait = Math.max(0, MIN_SPIN_MS - elapsed);
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = window.setTimeout(() => {
        refreshingRef.current = false;
        setRefreshing(false);
        pullDistRef.current = 0;
        setPullDist(0);
      }, wait);
    };

    const triggerRefresh = () => {
      if (refreshingRef.current) return;
      refreshingRef.current = true;
      setRefreshing(true);
      setPullDist(62);
      pullDistRef.current = 62;
      const startedAt = Date.now();
      let settled = false;

      const done = () => {
        if (settled) return;
        settled = true;
        finishRefresh(startedAt);
      };

      const event = new CustomEvent("rs:pull-refresh", {
        detail: { done },
      });
      window.dispatchEvent(event);

      try {
        router.refresh();
      } catch {
        /* ignore */
      }

      // Default completion if no listener calls done(), with 2.5s safety cap
      safetyTimerRef.current = window.setTimeout(done, MAX_SPIN_MS);
      window.setTimeout(() => {
        if (!settled) done();
      }, 900);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (refreshingRef.current) return;
      if (e.touches.length !== 1) return;
      if (window.scrollY > 0 || document.documentElement.scrollTop > 0) return;
      if (isEditableFocused() || hasBlockingDomOverlay()) return;
      if (isInsideScrolledContainer(e.target)) return;

      const touch = e.touches[0];
      startXRef.current = touch.clientX;
      startYRef.current = touch.clientY;
      axisLockedRef.current = "none";
      hapticFiredRef.current = false;
      trackingRef.current = true;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!trackingRef.current || refreshingRef.current) return;
      if (e.touches.length !== 1) {
        resetPull();
        return;
      }

      const touch = e.touches[0];
      const deltaX = touch.clientX - startXRef.current;
      const deltaY = touch.clientY - startYRef.current;

      if (axisLockedRef.current === "none") {
        if (Math.abs(deltaX) > 6 || Math.abs(deltaY) > 6) {
          if (deltaY > 0 && Math.abs(deltaY) > Math.abs(deltaX) && window.scrollY <= 0) {
            axisLockedRef.current = "vertical";
          } else {
            axisLockedRef.current = "horizontal";
            trackingRef.current = false;
            return;
          }
        } else {
          return;
        }
      }

      if (axisLockedRef.current !== "vertical") return;
      if (deltaY <= 0 || window.scrollY > 0) {
        resetPull();
        return;
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      const nextDist = dampPull(deltaY);
      pullDistRef.current = nextDist;
      setPullDist(nextDist);

      if (nextDist >= PULL_THRESHOLD && !hapticFiredRef.current) {
        hapticFiredRef.current = true;
        void triggerLightHaptic();
      } else if (nextDist < PULL_THRESHOLD && hapticFiredRef.current) {
        hapticFiredRef.current = false;
      }
    };

    const onTouchEnd = () => {
      if (!trackingRef.current) return;
      const dist = pullDistRef.current;
      trackingRef.current = false;
      axisLockedRef.current = "none";
      hapticFiredRef.current = false;

      if (dist >= PULL_THRESHOLD) {
        triggerRefresh();
      } else {
        pullDistRef.current = 0;
        setPullDist(0);
      }
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
      if (safetyTimerRef.current) window.clearTimeout(safetyTimerRef.current);
    };
  }, [router]);

  const progress = Math.min(1, pullDist / PULL_THRESHOLD);
  const visible = refreshing || pullDist > 2;
  const translateY = visible ? Math.min(82, pullDist) - 42 : -56;
  const scale = refreshing ? 1 : 0.72 + progress * 0.28;
  const rotation = refreshing ? 0 : progress * 240;
  const dashOffset = RING_CIRCUMFERENCE * (1 - (refreshing ? 0.75 : progress));

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-1/2 top-0 z-[1200] flex size-10 items-center justify-center rounded-full border border-slate-200/80 bg-white shadow-md will-change-transform md:top-16"
        style={{
          transform: `translate3d(-50%, ${translateY}px, 0) scale(${scale})`,
          opacity: visible ? Math.min(1, refreshing ? 1 : progress * 1.4) : 0,
          transition:
            pullDist === 0 || refreshing
              ? "transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease"
              : "none",
        }}
      >
        <svg
          className="absolute inset-0 size-full -rotate-90"
          viewBox="0 0 40 40"
        >
          <circle
            cx="20"
            cy="20"
            r={RING_RADIUS}
            fill="none"
            stroke="#F1F5F9"
            strokeWidth="2.5"
          />
          <circle
            cx="20"
            cy="20"
            r={RING_RADIUS}
            fill="none"
            stroke="#C86A37"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <RefreshCw
          className={`size-4 text-[#C86A37] ${refreshing ? "animate-spin" : ""}`}
          style={!refreshing ? { transform: `rotate(${rotation}deg)` } : undefined}
        />
      </div>
      {children}
    </>
  );
}
