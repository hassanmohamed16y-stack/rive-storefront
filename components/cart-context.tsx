"use client";

import { track } from "@/lib/pixel";
import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  addItem,
  CART_STORAGE_KEY,
  itemCount,
  loadCart,
  removeItem,
  saveCart,
  setQuantity,
  subtotalCents,
  emptyCart,
  type Cart,
  type CartItem,
} from "@/lib/cart";

/**
 * localStorage-backed external cart store. Mutations write through lib/cart
 * and notify subscribers; the "storage" event keeps other tabs in sync.
 */
const listeners = new Set<() => void>();

let cachedRaw: string | null = null;
let cachedCart: Cart = emptyCart();

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(CART_STORAGE_KEY);
  } catch {
    return null;
  }
}

function getSnapshot(): Cart {
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedCart = loadCart();
  }
  return cachedCart;
}

const serverCart = emptyCart();

function getServerSnapshot(): Cart {
  return serverCart;
}

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === CART_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function updateCart(updater: (current: Cart) => Cart): void {
  saveCart(updater(getSnapshot()));
  emit();
}

const hydrationSubscribe = () => () => {};

interface CartContextValue {
  cart: Cart;
  /** false during SSR/hydration, true once the client snapshot is in use. */
  ready: boolean;
  count: number;
  subtotal: number;
  isCartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  add: (item: Omit<CartItem, "quantity">, quantity?: number) => void;
  updateQuantity: (variantId: string, quantity: number) => void;
  remove: (variantId: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const cart = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const ready = useSyncExternalStore(
    hydrationSubscribe,
    () => true,
    () => false,
  );
  const [isCartOpen, setIsCartOpen] = useState(false);

  const openCart = useCallback(() => setIsCartOpen(true), []);
  const closeCart = useCallback(() => setIsCartOpen(false), []);

  const add = useCallback((item: Omit<CartItem, "quantity">, quantity = 1) => {
    updateCart((current) => addItem(current, item, quantity));
    setIsCartOpen(true);
    track("AddToCart", {
      content_ids: [item.productId],
      content_type: "product",
      content_name: item.name,
      value: (item.unitPriceCents * quantity) / 100,
      currency: "EGP",
    });
  }, []);

  const update = useCallback((variantId: string, quantity: number) => {
    updateCart((current) => setQuantity(current, variantId, quantity));
  }, []);

  const remove = useCallback((variantId: string) => {
    updateCart((current) => removeItem(current, variantId));
  }, []);

  const clearCart = useCallback(() => {
    updateCart(() => emptyCart());
  }, []);

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      ready,
      count: itemCount(cart),
      subtotal: subtotalCents(cart),
      isCartOpen,
      openCart,
      closeCart,
      add,
      updateQuantity: update,
      remove,
      clearCart,
    }),
    [cart, ready, isCartOpen, openCart, closeCart, add, update, remove, clearCart],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}
