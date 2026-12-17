"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Home, LayoutGrid, Search, ShoppingBag, X } from "lucide-react";
import { COPY } from "@/lib/copy";
import { useCart } from "@/components/cart-context";

/** Fixed bar at the bottom of phone screens: home, categories, search and the bag. */
export function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { count, openCart } = useCart();
  const [searchOpen, setSearchOpen] = useState(false);

  const itemClass = (active: boolean) =>
    `flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 text-[11px] transition-colors ${
      active ? "text-primary" : "text-rive-text-soft hover:text-rive-ink"
    }`;

  const handleSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const term = String(new FormData(e.currentTarget).get("q") ?? "").trim();
    if (!term) return;
    setSearchOpen(false);
    router.push(`/shop?search=${encodeURIComponent(term)}`);
  };

  return (
    <div className="lg:hidden">
      {searchOpen && (
        <form
          role="search"
          onSubmit={handleSearch}
          className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 flex items-center gap-2 border-t border-rive-border bg-rive-bg px-4 py-3"
        >
          <input
            type="search"
            name="q"
            autoFocus
            placeholder={COPY.shopPage.searchPlaceholder}
            aria-label={COPY.shopPage.searchLabel}
            className="min-h-[44px] flex-1 border border-rive-border bg-white px-4 text-sm text-rive-ink placeholder:text-rive-text-soft focus:border-primary focus:outline-none"
          />
          <button type="submit" className="min-h-[44px] bg-rive-ink px-5 text-sm text-white">
            {COPY.header.searchSubmit}
          </button>
        </form>
      )}

      <nav
        aria-label={COPY.bottomNav.label}
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-rive-border bg-rive-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm"
      >
        <Link href="/" className={itemClass(pathname === "/")}>
          <Home className="h-5 w-5" strokeWidth={1.5} />
          <span>{COPY.bottomNav.home}</span>
        </Link>
        <Link href="/categories" className={itemClass(pathname.startsWith("/categories"))}>
          <LayoutGrid className="h-5 w-5" strokeWidth={1.5} />
          <span>{COPY.bottomNav.categories}</span>
        </Link>
        <button
          type="button"
          onClick={() => setSearchOpen((open) => !open)}
          aria-expanded={searchOpen}
          className={itemClass(searchOpen)}
        >
          {searchOpen ? <X className="h-5 w-5" strokeWidth={1.5} /> : <Search className="h-5 w-5" strokeWidth={1.5} />}
          <span>{searchOpen ? COPY.bottomNav.closeSearch : COPY.bottomNav.search}</span>
        </button>
        <button type="button" onClick={openCart} className={itemClass(false)}>
          <span className="relative">
            <ShoppingBag className="h-5 w-5" strokeWidth={1.5} />
            {count > 0 && (
              <span
                data-testid="bottom-nav-cart-count"
                className="absolute -top-1.5 -right-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[10px] text-white"
              >
                {count}
              </span>
            )}
          </span>
          <span>{COPY.bottomNav.cart}</span>
        </button>
      </nav>
    </div>
  );
}
