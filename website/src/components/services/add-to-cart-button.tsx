"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, ShoppingCart, ArrowRight } from "lucide-react";
import type { ServiceDoc } from "@/lib/booking/types";
import { useCart } from "@/context/cart-context";
import { useServiceModal } from "@/context/service-modal-context";
import { buildLineId } from "@/lib/cart/storage";
import { getServicePath } from "@/lib/catalog/slug";
import { isEntityComingSoon } from "@/lib/catalog/coming-soon";
import {
  getActiveVariations,
  serviceHasVariations,
} from "@/lib/services/pricing";

type AddToCartButtonProps = {
  service: ServiceDoc;
  variationId?: string | null;
  className?: string;
  size?: "sm" | "md";
  variant?: "default" | "urbanFloating";
  showViewOptionsOnly?: boolean;
  onAction?: (info: { variationId?: string; lineId: string }) => void;
};

export function AddToCartButton({
  service,
  variationId,
  className = "",
  size = "md",
  variant = "default",
  showViewOptionsOnly = false,
  onAction,
}: AddToCartButtonProps) {
  const router = useRouter();
  const { items, addItem, updateQuantity } = useCart();
  const { openServiceModal } = useServiceModal();
  const [error, setError] = useState("");

  const hasVar = serviceHasVariations(service);
  const variations = getActiveVariations(service);
  const isComingSoon = isEntityComingSoon(service);

  // If service has variations and no specific variation is passed, we check if any variation of this service is in cart
  const targetVariationId = variationId ?? (hasVar && variations.length === 1 ? variations[0]?.id : undefined);

  const lineId = useMemo(() => {
    return buildLineId(service.id, targetVariationId || undefined);
  }, [service.id, targetVariationId]);

  // Find existing cart row
  const cartItem = useMemo(() => {
    if (lineId) {
      const match = items.find((i) => i.lineId === lineId);
      if (match) return match;
    }
    // If hasVar and no specific variation chosen, find if any variation of this service is in cart
    if (hasVar && !variationId) {
      return items.find((i) => i.serviceId === service.id);
    }
    return undefined;
  }, [items, lineId, hasVar, variationId, service.id]);

  const quantity = cartItem ? Math.max(0, cartItem.quantity) : 0;
  const activeLineId = cartItem?.lineId || lineId;

  const handleInitialAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setError("");

    if (isComingSoon) {
      openServiceModal(service);
      return;
    }

    // If service has multiple selectable variations and none specified, open bottom-sheet modal
    if (hasVar && !variationId && variations.length > 1) {
      openServiceModal(service);
      return;
    }

    try {
      if (hasVar) {
        const vId = targetVariationId || variations[0]?.id;
        const v = variations.find((x) => x.id === vId) || variations[0];
        if (!v) {
          router.push(getServicePath(service));
          return;
        }
        addItem(service, 1, {
          id: v.id,
          title: v.title,
          price: v.price,
          imageUrl: v.imageUrl || v.image || undefined,
          duration: v.duration ?? undefined,
        });
        onAction?.({ variationId: v.id, lineId: buildLineId(service.id, v.id) });
      } else {
        addItem(service, 1);
        onAction?.({ lineId: buildLineId(service.id) });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add to cart");
    }
  };

  const handleMinus = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setError("");
    if (!activeLineId) return;
    try {
      updateQuantity(activeLineId, quantity - 1);
      onAction?.({ variationId: variationId || undefined, lineId: activeLineId });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update cart");
    }
  };

  const handlePlus = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setError("");
    if (!activeLineId) return;
    try {
      updateQuantity(activeLineId, quantity + 1);
      onAction?.({ variationId: variationId || undefined, lineId: activeLineId });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update cart");
    }
  };

  const isSmall = size === "sm";

  if (isComingSoon) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          openServiceModal(service);
        }}
        className={`inline-flex items-center justify-center rounded-lg border border-amber-200 bg-amber-50 px-3 font-bold text-amber-800 ${
          isSmall ? "h-8 text-xs" : "h-[34px] text-xs"
        } ${className}`}
      >
        Coming Soon
      </button>
    );
  }

  // If service has multiple variations and user is on a card (not detail page with variation selected)
  if (hasVar && !variationId && variations.length > 1 && (showViewOptionsOnly || quantity === 0)) {
    if (variant === "urbanFloating") {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            openServiceModal(service);
          }}
          className={`inline-flex items-center justify-center rounded-[8px] bg-white min-w-[70px] h-[34px] px-4 text-sm font-bold text-[#C86A37] shadow-[0_2px_6px_rgba(0,0,0,0.08)] border border-slate-200/90 hover:bg-purple-50/50 active:scale-95 transition-all duration-200 select-none ${className}`}
        >
          Add
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          openServiceModal(service);
        }}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#C86A37]/35 bg-white font-bold text-[#C86A37] shadow-xs transition hover:bg-[#C86A37] hover:text-white ${
          isSmall ? "h-8 px-3 text-xs" : "h-10 px-4 text-sm"
        } ${className}`}
      >
        <span>View Options</span>
        <ArrowRight className="size-3.5" />
      </button>
    );
  }

  // Active Stepper state when item is in cart
  if (quantity > 0) {
    if (variant === "urbanFloating") {
      return (
        <div className={`relative ${className}`}>
          <div
            className="inline-flex items-center rounded-[8px] bg-white shadow-[0_2px_6px_rgba(0,0,0,0.08)] border border-slate-200/90 h-[34px] min-w-[74px] select-none"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <button
              type="button"
              onClick={handleMinus}
              aria-label="Decrease quantity"
              className="flex items-center justify-center text-[#C86A37] hover:bg-purple-50 active:scale-90 transition-transform w-7 h-full"
            >
              <Minus className="size-3" strokeWidth={2.5} />
            </button>
            <span className="text-center font-bold text-[#C86A37] tabular-nums text-sm px-1 min-w-[20px]">
              {quantity}
            </span>
            <button
              type="button"
              onClick={handlePlus}
              aria-label="Increase quantity"
              className="flex items-center justify-center text-[#C86A37] hover:bg-purple-50 active:scale-90 transition-transform w-7 h-full"
            >
              <Plus className="size-3" strokeWidth={2.5} />
            </button>
          </div>
          {error ? (
            <span className="absolute top-full right-0 text-[10px] text-red-600 mt-1 whitespace-nowrap bg-white px-1 rounded shadow">
              {error}
            </span>
          ) : null}
        </div>
      );
    }

    return (
      <div className={`flex flex-col items-start ${className}`}>
        <div
          className={`inline-flex items-center rounded-xl border-1.5 border-[#C86A37] bg-[#FFF7ED] shadow-xs select-none ${
            isSmall ? "h-8" : "h-10"
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={handleMinus}
            aria-label="Decrease quantity"
            className={`flex items-center justify-center text-[#C86A37] hover:bg-[#FFEDD5] active:scale-90 transition-transform ${
              isSmall ? "w-8 h-8" : "w-9 h-10"
            }`}
          >
            <Minus className={isSmall ? "size-3.5" : "size-4"} strokeWidth={2.5} />
          </button>
          <span
            className={`text-center font-extrabold text-[#C86A37] tabular-nums ${
              isSmall ? "min-w-[24px] text-xs px-1" : "min-w-[32px] text-sm px-1.5"
            }`}
          >
            {quantity}
          </span>
          <button
            type="button"
            onClick={handlePlus}
            aria-label="Increase quantity"
            className={`flex items-center justify-center text-[#C86A37] hover:bg-[#FFEDD5] active:scale-90 transition-transform ${
              isSmall ? "w-8 h-8" : "w-9 h-10"
            }`}
          >
            <Plus className={isSmall ? "size-3.5" : "size-4"} strokeWidth={2.5} />
          </button>
        </div>
        {error ? <span className="text-[10px] text-red-600 mt-1">{error}</span> : null}
      </div>
    );
  }

  // Initial State: + Add / Book
  if (variant === "urbanFloating") {
    return (
      <div className={`relative ${className}`}>
        <button
          type="button"
          onClick={handleInitialAdd}
          className="inline-flex items-center justify-center rounded-[8px] bg-white min-w-[70px] h-[34px] px-4 text-sm font-bold text-[#C86A37] shadow-[0_2px_6px_rgba(0,0,0,0.08)] border border-slate-200/90 hover:bg-purple-50/50 active:scale-95 transition-all duration-200 select-none"
        >
          Add
        </button>
        {error ? (
          <span className="absolute top-full right-0 text-[10px] text-red-600 mt-1 whitespace-nowrap bg-white px-1 rounded shadow">
            {error}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`flex flex-col items-start ${className}`}>
      <button
        type="button"
        onClick={handleInitialAdd}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#C86A37]/35 bg-white font-bold text-[#C86A37] shadow-xs transition hover:bg-[#C86A37] hover:text-white active:scale-95 ${
          isSmall ? "h-8 px-3 text-xs" : "h-10 px-4 text-sm"
        } ${className}`}
      >
        <ShoppingCart className={isSmall ? "size-3" : "size-3.5"} />
        <span>+ Add / Book</span>
      </button>
      {error ? <span className="text-[10px] text-red-600 mt-1">{error}</span> : null}
    </div>
  );
}
