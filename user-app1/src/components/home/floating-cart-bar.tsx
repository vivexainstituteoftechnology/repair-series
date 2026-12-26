"use client";

import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ShoppingBag, ArrowRight, CheckCircle2, X } from "lucide-react";
import { useCart } from "@/context/cart-context";

/**
 * Single reusable bottom cart-success popup & floating cart summary bar.
 * Mounted once in RootLayout so it behaves identically on Home, Cleaning,
 * Category, Service Details, Search Results, and Related Services Slider.
 */
export function FloatingCartBar() {
  const pathname = usePathname() || "";
  const { items, itemCount, openCart, lastAddedEvent, dismissLastAdded } = useCart();
  const [dismissedAtCount, setDismissedAtCount] = useState<number | null>(null);
  const [showAddedBanner, setShowAddedBanner] = useState(false);

  // Re-open whenever a new item is explicitly added (even if user previously dismissed it)
  useEffect(() => {
    if (!lastAddedEvent) {
      setShowAddedBanner(false);
      return;
    }
    setDismissedAtCount(null);
    setShowAddedBanner(true);
    const timer = window.setTimeout(() => {
      setShowAddedBanner(false);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [lastAddedEvent?.id]);

  // Clear manual dismissal if cart becomes empty
  useEffect(() => {
    if (itemCount === 0 && dismissedAtCount !== null) {
      setDismissedAtCount(null);
    }
  }, [itemCount, dismissedAtCount]);

  const categoryCount = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.categoryId) set.add(item.categoryId);
    }
    return Math.max(1, set.size);
  }, [items]);

  const totalEstimate = useMemo(() => {
    return items.reduce((sum, item) => sum + (Number(item.price) || 0) * (item.quantity || 1), 0);
  }, [items]);

  const isManuallyDismissed = dismissedAtCount !== null && !showAddedBanner;

  const shouldHide =
    itemCount === 0 ||
    isManuallyDismissed ||
    pathname.startsWith("/cart") ||
    pathname.startsWith("/book");

  if (shouldHide) return null;

  const addedLabel = lastAddedEvent
    ? lastAddedEvent.variationTitle
      ? `${lastAddedEvent.serviceName} (${lastAddedEvent.variationTitle})`
      : lastAddedEvent.serviceName
    : "";

  return (
    <div className="fixed bottom-20 sm:bottom-24 mb-2 inset-x-0 z-50 flex flex-col items-center gap-2 px-4 pointer-events-none animate-in fade-in slide-in-from-bottom-3 duration-300">
      {showAddedBanner && lastAddedEvent ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto flex items-center gap-2 rounded-full bg-emerald-600/95 backdrop-blur-md px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg max-w-xl"
        >
          <CheckCircle2 className="size-3.5 shrink-0 text-emerald-100" />
          <span className="truncate">
            Added to cart: <span className="font-bold">{addedLabel}</span>
          </span>
        </div>
      ) : null}

      <div className="pointer-events-auto flex items-center justify-between gap-3 sm:gap-6 rounded-2xl bg-white/85 backdrop-blur-xl backdrop-saturate-150 px-4 sm:px-5 py-3 shadow-[0_8px_32px_rgba(15,23,42,0.14),inset_0_1px_0_rgba(255,255,255,0.7)] border border-white/70 ring-1 ring-slate-900/5 max-w-xl w-full">
        {/* Left item & category count */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF7ED] text-[#C86A37] border border-[#C86A37]/15 shadow-xs">
            <ShoppingBag className="size-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-sm text-slate-900 truncate">
                {itemCount} {itemCount === 1 ? "item" : "items"} in cart
              </span>
              <span className="hidden sm:inline-block text-xs font-semibold text-slate-400">·</span>
              <span className="hidden sm:inline-block text-xs font-semibold text-slate-700 truncate">
                from {categoryCount} {categoryCount === 1 ? "category" : "categories"}
              </span>
            </div>
            {totalEstimate > 0 ? (
              <p className="text-xs font-bold text-[#C86A37]">
                ₹{totalEstimate.toLocaleString("en-IN")}{" "}
                <span className="text-[11px] font-medium text-slate-500">(est.)</span>
              </p>
            ) : null}
          </div>
        </div>

        {/* Right CTA button & close icon */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowAddedBanner(false);
              dismissLastAdded();
              openCart();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#C86A37] to-[#A85028] px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-[0_4px_14px_rgba(200,106,55,0.35)] border border-white/20 transition-all active:scale-95 hover:opacity-95 cursor-pointer"
          >
            <span>View Cart</span>
            <ArrowRight className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAddedBanner(false);
              dismissLastAdded();
              setDismissedAtCount(itemCount);
            }}
            aria-label="Dismiss floating cart"
            className="flex size-8 items-center justify-center rounded-lg bg-slate-100/80 hover:bg-slate-200/80 text-slate-500 hover:text-slate-800 border border-slate-200/60 transition-colors cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
