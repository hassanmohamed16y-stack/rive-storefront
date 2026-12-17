"use client";

import Link from "next/link";
import { useCart } from "@/components/cart-context";

export function CartBadge() {
  const { count, ready } = useCart();
  return (
    <Link
      href="/cart"
      aria-label="السلة"
      className="relative inline-flex items-center justify-center rounded-full p-2 text-rive-brown transition-colors hover:bg-rive-beige-dark"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-6 w-6"
      >
        <path d="M6 7h12l-1.2 12.2a1.5 1.5 0 0 1-1.5 1.3H8.7a1.5 1.5 0 0 1-1.5-1.3L6 7Z" />
        <path d="M9 10V6a3 3 0 0 1 6 0v4" />
      </svg>
      {ready && count > 0 && (
        <span
          data-testid="cart-count"
          className="absolute -top-0.5 -start-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rive-gold px-1 text-xs font-bold text-rive-brown-dark"
        >
          {count}
        </span>
      )}
    </Link>
  );
}
