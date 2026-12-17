"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { getPublicSiteSettings } from "@/lib/api";
import { decimalToCents } from "@/lib/money";
import { useCart } from "@/components/cart-context";
import { CartView } from "@/components/cart-view";
import { useDialog } from "@/components/use-dialog";

export function CartDrawer() {
  const { isCartOpen, closeCart } = useCart();
  const [freeShippingCents, setFreeShippingCents] = useState<number | null>(null);
  const [minimumOrderCents, setMinimumOrderCents] = useState<number>(0);

  const panelRef = useDialog<HTMLDivElement>(isCartOpen, closeCart);

  useEffect(() => {
    if (!isCartOpen) return;
    let active = true;
    getPublicSiteSettings()
      .then((settings) => {
        if (!active) return;
        setFreeShippingCents(settings.freeShippingThreshold ? decimalToCents(settings.freeShippingThreshold) : null);
        setMinimumOrderCents(decimalToCents(settings.minimumOrderAmount));
      })
      .catch(() => {
        // Keep current state on error
      });
    return () => {
      active = false;
    };
  }, [isCartOpen]);

  if (!isCartOpen || typeof document === "undefined") return null;

  // Rendered in a portal: the header uses backdrop-blur, which would otherwise
  // make this "fixed" panel position itself relative to the header box.
  return createPortal(
    <div className="fixed inset-0 z-50">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity" onClick={closeCart} />

      {/* Drawer Panel: Slide from Left (yasar) */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="سلة التسوق"
        tabIndex={-1}
        className="fixed inset-y-0 left-0 z-50 flex h-full w-full max-w-md flex-col bg-rive-bg p-6 shadow-xl border-r border-rive-border overflow-y-auto"
      >
        <CartView
          freeShippingThresholdCents={freeShippingCents}
          minimumOrderAmountCents={minimumOrderCents}
          onClose={closeCart}
          isDrawer
        />
      </div>
    </div>,
    document.body,
  );
}
