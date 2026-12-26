"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { ServiceDoc } from "@/lib/booking/types";
import {
  buildLineId,
  cartItemCount,
  cartItemFromService,
  loadCartFromStorage,
  saveCartToStorage,
  type CartItem,
} from "@/lib/cart/storage";
import { serviceHasVariations } from "@/lib/services/pricing";

type CartVariationInput = {
  id: string;
  title: string;
  price: number;
  imageUrl?: string;
  duration?: number | string;
};

export type CartAddedEvent = {
  id: number;
  lineId: string;
  serviceName: string;
  variationTitle?: string | null;
  quantityAdded: number;
};

type CartContextValue = {
  items: CartItem[];
  itemCount: number;
  isCartOpen: boolean;
  lastAddedEvent: CartAddedEvent | null;
  dismissLastAdded: () => void;
  openCart: () => void;
  closeCart: () => void;
  toggleCart: () => void;
  addItem: (
    service: ServiceDoc,
    quantity?: number,
    variation?: CartVariationInput,
  ) => void;
  /** Ensures at least 1 unit of this service/variation exists in cart without duplicating on repeated Book Now clicks. */
  ensureItem: (
    service: ServiceDoc,
    variation?: CartVariationInput,
  ) => CartItem;
  updateQuantity: (lineId: string, quantity: number) => void;
  removeItem: (lineId: string) => void;
  clearCart: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [lastAddedEvent, setLastAddedEvent] = useState<CartAddedEvent | null>(null);
  const lastEventSeqRef = useRef(0);
  const lastAddSignatureRef = useRef<{ sig: string; at: number }>({ sig: "", at: 0 });

  const dismissLastAdded = useCallback(() => setLastAddedEvent(null), []);
  const emitAddedEvent = useCallback((incoming: CartItem, qtyAdded: number) => {
    const now = Date.now();
    const sig = `${incoming.lineId}:${qtyAdded}`;
    // Guard against accidental duplicate toast triggers within 250ms for identical add action
    if (lastAddSignatureRef.current.sig === sig && now - lastAddSignatureRef.current.at < 250) {
      return;
    }
    lastAddSignatureRef.current = { sig, at: now };
    lastEventSeqRef.current += 1;
    setLastAddedEvent({
      id: lastEventSeqRef.current,
      lineId: incoming.lineId,
      serviceName: incoming.name,
      variationTitle: incoming.variationTitle ?? null,
      quantityAdded: qtyAdded,
    });
  }, []);

  const openCart = useCallback(() => setIsCartOpen(true), []);
  const closeCart = useCallback(() => setIsCartOpen(false), []);
  const toggleCart = useCallback(() => setIsCartOpen((prev) => !prev), []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setItems(loadCartFromStorage());
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveCartToStorage(items);
  }, [items, hydrated]);

  const addItem = useCallback(
    (
      service: ServiceDoc,
      quantity = 1,
      variation?: CartVariationInput,
    ) => {
      if (serviceHasVariations(service) && !variation) {
        throw new Error("Please select a service option before adding to cart.");
      }
      const incoming = cartItemFromService(service, quantity, variation);
      setItems((prev) => {
        const idx = prev.findIndex((p) => p.lineId === incoming.lineId);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = {
            ...next[idx],
            price: incoming.price,
            durationMinutes: incoming.durationMinutes ?? next[idx].durationMinutes,
            quantity: next[idx].quantity + quantity,
          };
          saveCartToStorage(next);
          return next;
        }
        const next = [...prev, incoming];
        saveCartToStorage(next);
        return next;
      });
      emitAddedEvent(incoming, quantity);
    },
    [emitAddedEvent],
  );

  const ensureItem = useCallback(
    (
      service: ServiceDoc,
      variation?: CartVariationInput,
    ): CartItem => {
      if (serviceHasVariations(service) && !variation) {
        throw new Error("Please select a service option before continuing.");
      }
      const incoming = cartItemFromService(service, 1, variation);
      const targetLineId = buildLineId(service.id, variation?.id);
      setItems((prev) => {
        if (prev.some((p) => p.lineId === targetLineId && p.quantity > 0)) {
          return prev;
        }
        const next = [...prev.filter((p) => p.lineId !== targetLineId), incoming];
        saveCartToStorage(next);
        emitAddedEvent(incoming, 1);
        return next;
      });
      return incoming;
    },
    [emitAddedEvent],
  );

  const updateQuantity = useCallback((lineId: string, quantity: number) => {
    const q = Math.round(quantity);
    if (q <= 0) {
      setItems((prev) => prev.filter((i) => i.lineId !== lineId));
      return;
    }
    setItems((prev) =>
      prev.map((i) => (i.lineId === lineId ? { ...i, quantity: q } : i)),
    );
  }, []);

  const removeItem = useCallback((lineId: string) => {
    setItems((prev) => prev.filter((i) => i.lineId !== lineId));
  }, []);

  const clearCart = useCallback(() => setItems([]), []);

  const value = useMemo(
    () => ({
      items,
      itemCount: cartItemCount(items),
      isCartOpen,
      lastAddedEvent,
      dismissLastAdded,
      openCart,
      closeCart,
      toggleCart,
      addItem,
      ensureItem,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [items, isCartOpen, lastAddedEvent, dismissLastAdded, openCart, closeCart, toggleCart, addItem, ensureItem, updateQuantity, removeItem, clearCart],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
