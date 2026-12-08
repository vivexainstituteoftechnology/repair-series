"use client";

import { useEffect, useRef } from "react";

type OverlayEntry = {
  id: symbol;
  close: () => void;
};

const stack: OverlayEntry[] = [];

/** Closes the topmost active modal/bottom sheet if any; returns true if handled. */
export function closeTopOverlay(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top.close();
  return true;
}

export function hasOpenOverlay(): boolean {
  return stack.length > 0;
}

export function useRegisterOverlay(isOpen: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!isOpen) return;
    const id = Symbol("overlay");
    stack.push({ id, close: () => closeRef.current() });
    return () => {
      const idx = stack.findIndex((e) => e.id === id);
      if (idx >= 0) stack.splice(idx, 1);
    };
  }, [isOpen]);
}
