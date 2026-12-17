"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X, ShoppingBag, Search } from "lucide-react";
import type { Category, SiteSettings } from "@/lib/types";
import { useDialog } from "@/components/use-dialog";
import { COPY } from "@/lib/copy";
import { useCart } from "@/components/cart-context";
import { CartDrawer } from "@/components/cart-drawer";

interface HeaderProps {
  settings: SiteSettings | null;
  categories: Category[];
}

export function Header({ settings }: HeaderProps) {
  const pathname = usePathname();
  const { count, openCart } = useCart();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const menuRef = useDialog<HTMLDivElement>(mobileMenuOpen, () => setMobileMenuOpen(false));

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const term = String(formData.get("q") ?? "").trim();
    if (!term) return;
    setSearchOpen(false);
    router.push(`/shop?search=${encodeURIComponent(term)}`);
  };

  const navItems = [
    { href: "/", label: COPY.header.nav.home },
    { href: "/shop", label: COPY.header.nav.shop },
    { href: "/categories", label: COPY.header.nav.categories },
    { href: "/collections", label: COPY.header.nav.collections },
    { href: "/offers", label: COPY.header.nav.offers, badge: COPY.header.nav.offersBadge },
    { href: "/under-200", label: COPY.header.nav.under200 },
    { href: "/about", label: COPY.header.nav.about },
    { href: "/contact", label: COPY.header.nav.contact },
  ];

  // Desktop bar keeps five destinations; the phone drawer still lists everything.
  const desktopNavItems = [
    { href: "/shop", label: COPY.header.nav.shopShort },
    { href: "/collections", label: COPY.header.nav.collections },
    { href: "/offers", label: COPY.header.nav.offers },
    { href: "/about", label: COPY.header.nav.story },
    { href: "/contact", label: COPY.header.nav.contactShort },
  ];

  const storeTitle = settings?.storeName || "RIVÉ";

  return (
    <header className="sticky top-0 z-40 w-full border-b border-rive-border/70 bg-rive-bg/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8 py-3">
        {/* Mobile menu button */}
        <div className="flex items-center lg:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="افتح القائمة"
            className="flex h-11 w-11 items-center justify-center rounded-md text-rive-text hover:text-primary transition-colors"
          >
            <Menu className="h-6 w-6" />
          </button>
        </div>

        {/* Brand Logo */}
        <div className="flex flex-col items-center">
          <Link href="/" className="flex flex-col items-center group">
            <span className="font-cinzel text-2xl font-semibold tracking-[0.2em] text-rive-ink group-hover:text-primary transition-colors">
              {storeTitle}
            </span>
            <span className="text-[10px] text-rive-text-soft font-medium -mt-1 tracking-wider">
              {COPY.header.logoSubtitle}
            </span>
          </Link>
        </div>

        {/* Desktop Navigation */}
        <nav className="hidden lg:flex items-center gap-1 xl:gap-3">
          {desktopNavItems.map((item) => {
            const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`relative px-3 py-2 text-sm transition-colors hover:text-primary min-h-[44px] flex items-center ${
                  isActive ? "text-primary" : "text-rive-ink"
                }`}
              >
                <span>{item.label}</span>
                {isActive && <span className="absolute bottom-1 left-3 right-3 h-px bg-rive-gold" />}
              </Link>
            );
          })}
        </nav>

        {/* Search + Cart */}
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => setSearchOpen((open) => !open)}
            aria-label={searchOpen ? COPY.header.closeSearch : COPY.header.openSearch}
            aria-expanded={searchOpen}
            className="hidden lg:flex h-11 w-11 items-center justify-center rounded-md text-rive-text hover:text-primary transition-colors"
          >
            {searchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={openCart}
            aria-label={count > 0 ? `سلة التسوق، ${count}` : "سلة التسوق"}
            className="relative flex h-11 w-11 items-center justify-center rounded-md text-rive-text hover:text-primary transition-colors"
          >
            <ShoppingBag className="h-6 w-6" />
            {count > 0 && (
              <span
                data-testid="cart-count"
                className="absolute top-1 right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-white"
              >
                {count}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Search bar */}
      {searchOpen && (
        <div className="border-t border-rive-border bg-rive-surface">
          <form
            role="search"
            onSubmit={handleSearchSubmit}
            className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-3 sm:px-6 lg:px-8"
          >
            <input
              type="search"
              name="q"
              autoFocus
              placeholder={COPY.shopPage.searchPlaceholder}
              aria-label={COPY.shopPage.searchLabel}
              className="min-h-[44px] flex-1 rounded-xl border border-rive-border bg-rive-bg px-4 text-sm text-rive-text placeholder:text-rive-text-soft focus:border-primary focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-white transition-colors hover:bg-primary-dark"
            >
              {COPY.header.searchSubmit}
            </button>
          </form>
        </div>
      )}

      {/* Cart Drawer */}
      <CartDrawer />

      {/* Mobile Menu Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          {/* Backdrop */}
          <div className="fixed inset-0 bg-black/40 transition-opacity" onClick={() => setMobileMenuOpen(false)} />

          {/* Drawer Content */}
          <div
            ref={menuRef}
            role="dialog"
            aria-modal="true"
            aria-label="القائمة"
            tabIndex={-1}
            className="relative flex w-full max-w-xs flex-col bg-rive-surface p-6 shadow-xl border-l border-rive-border h-full overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-4 border-b border-rive-border">
              <Link href="/" onClick={() => setMobileMenuOpen(false)} className="flex flex-col">
                <span className="font-cinzel text-xl font-bold tracking-[0.15em] text-primary">{storeTitle}</span>
                <span className="text-[10px] text-rive-text-soft">{COPY.header.logoSubtitle}</span>
              </Link>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="إغلاق القائمة"
                className="flex h-11 w-11 items-center justify-center rounded-md text-rive-text hover:text-primary"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            <nav className="mt-6 flex flex-col space-y-2">
              {navItems.map((item) => {
                const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center justify-between rounded-lg px-4 py-3 text-base font-medium min-h-[44px] transition-colors ${
                      isActive
                        ? "bg-rive-surface-2 text-primary font-bold"
                        : "text-rive-text hover:bg-rive-surface-2/50 hover:text-primary"
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.badge && (
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      )}
    </header>
  );
}
