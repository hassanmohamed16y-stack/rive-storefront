"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SlidersHorizontal, X, Search } from "lucide-react";
import type { Category } from "@/lib/types";
import { COPY } from "@/lib/copy";

interface ShopFiltersProps {
  categories: Category[];
  totalProducts: number;
}

export function ShopFilters({ categories, totalProducts }: ShopFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const getParam = (key: string) => searchParams.get(key) ?? "";

  const currentCategory = getParam("category");
  const currentSearch = getParam("search");
  const currentMinPrice = getParam("minPrice");
  const currentMaxPrice = getParam("maxPrice");
  const currentHasDiscount = getParam("hasDiscount") === "true";
  const currentInStockOnly = getParam("inStockOnly") === "true";
  const currentSort = getParam("sort");

  const updateParams = (updates: Record<string, string | null | undefined>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined && value !== null && value !== "") {
        params.set(key, value);
      } else {
        params.delete(key);
      }
    }
    params.delete("page");
    const qs = params.toString();
    router.push(qs ? `/shop?${qs}` : "/shop");
  };

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const searchVal = String(formData.get("search") ?? "").trim();
    updateParams({ search: searchVal });
  };

  const handleCategoryClick = (categorySlug: string) => {
    updateParams({ category: categorySlug });
  };

  const handleClearAll = () => {
    router.push("/shop");
  };

  // Active category name lookup
  const activeCategoryObj = categories.find((c) => c.slug === currentCategory);

  // Check if any filter is active
  const hasActiveFilters = Boolean(
    currentCategory || currentSearch || currentMinPrice || currentMaxPrice || currentHasDiscount || currentInStockOnly,
  );

  return (
    <div className="flex flex-col gap-6 w-full">
      {/* 1. Header Section */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between border-b border-rive-border pb-4">
        <div>
          <h1 className="text-2xl font-bold text-rive-text sm:text-3xl">{COPY.shopPage.headerTitle}</h1>
          <p className="text-sm text-rive-text-soft mt-1">{COPY.shopPage.availableDesigns(totalProducts)}</p>
        </div>
      </div>

      {/* 2. Category Pills (Horizontal Scroll) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
        <button
          type="button"
          onClick={() => handleCategoryClick("")}
          className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors min-h-[44px] flex items-center ${
            !currentCategory
              ? "bg-primary text-white"
              : "bg-rive-surface text-rive-text border border-rive-border hover:border-primary"
          }`}
        >
          {COPY.shopPage.allCategories}
        </button>
        {categories.map((cat) => {
          const isActive = currentCategory === cat.slug;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleCategoryClick(cat.slug)}
              className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors min-h-[44px] flex items-center ${
                isActive
                  ? "bg-primary text-white"
                  : "bg-rive-surface text-rive-text border border-rive-border hover:border-primary"
              }`}
            >
              {cat.name}
            </button>
          );
        })}
      </div>

      {/* 3. Search + Filter Button + Sort Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Search Bar */}
        <form onSubmit={handleSearchSubmit} className="relative flex flex-1 items-center">
          <input
            type="search"
            name="search"
            defaultValue={currentSearch}
            placeholder={COPY.shopPage.searchPlaceholder}
            aria-label={COPY.shopPage.searchLabel}
            className="w-full rounded-xl border border-rive-border bg-rive-surface py-2.5 pe-10 ps-4 text-sm text-rive-text placeholder:text-rive-text-soft/60 focus:border-primary focus:outline-none min-h-[44px]"
          />
          <button
            type="submit"
            aria-label={COPY.shopPage.searchLabel}
            className="absolute end-1 flex h-10 w-10 items-center justify-center rounded-lg text-rive-text-soft hover:text-primary transition-colors"
          >
            <Search className="h-4 w-4" />
          </button>
        </form>

        {/* Filter Drawer Toggle & Sort Select */}
        <div className="flex items-center gap-2">
          {/* Filter Drawer Button */}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-rive-border bg-rive-surface px-4 py-2.5 text-sm font-semibold text-rive-text hover:border-primary transition-colors min-h-[44px]"
          >
            <SlidersHorizontal className="h-4 w-4 text-primary" />
            <span>{COPY.shopPage.filterButton}</span>
            {hasActiveFilters && <span className="flex h-2 w-2 rounded-full bg-primary" />}
          </button>

          {/* Sort Selector */}
          <div className="relative">
            <select
              aria-label={COPY.shopPage.sortLabel}
              value={currentSort || "default"}
              onChange={(e) =>
                updateParams({
                  sort: e.target.value === "default" ? "" : e.target.value,
                })
              }
              className="rounded-xl border border-rive-border bg-rive-surface px-4 py-2.5 text-sm font-semibold text-rive-text hover:border-primary focus:border-primary focus:outline-none min-h-[44px] cursor-pointer"
            >
              <option value="default">{COPY.shopPage.sortOptions.default}</option>
              <option value="price-asc">{COPY.shopPage.sortOptions.priceAsc}</option>
              <option value="price-desc">{COPY.shopPage.sortOptions.priceDesc}</option>
              <option value="name">{COPY.shopPage.sortOptions.nameAsc}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Explanatory note for local sorting & in-stock filter */}
      <p className="text-[11px] text-rive-text-soft/80 -mt-2">{COPY.shopPage.localSortNote}</p>

      {/* 4. Active Filter Chips */}
      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-rive-border/50">
          <span className="text-xs font-medium text-rive-text-soft me-1">الفلاتر النشطة:</span>

          {currentSearch && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rive-surface-2 border border-rive-border px-3 py-1 text-xs text-rive-text">
              <span>بحث: &ldquo;{currentSearch}&rdquo;</span>
              <button
                type="button"
                onClick={() => updateParams({ search: "" })}
                aria-label="إزالة بحث"
                className="hover:text-primary"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {activeCategoryObj && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rive-surface-2 border border-rive-border px-3 py-1 text-xs text-rive-text">
              <span>القسم: {activeCategoryObj.name}</span>
              <button
                type="button"
                onClick={() => updateParams({ category: "" })}
                aria-label="إزالة القسم"
                className="hover:text-primary"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {currentMinPrice && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rive-surface-2 border border-rive-border px-3 py-1 text-xs text-rive-text">
              <span>أقل سعر: {currentMinPrice} ج.م</span>
              <button
                type="button"
                onClick={() => updateParams({ minPrice: "" })}
                aria-label="إزالة السعر الأدنى"
                className="hover:text-primary"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {currentMaxPrice && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rive-surface-2 border border-rive-border px-3 py-1 text-xs text-rive-text">
              <span>أعلى سعر: {currentMaxPrice} ج.م</span>
              <button
                type="button"
                onClick={() => updateParams({ maxPrice: "" })}
                aria-label="إزالة السعر الأقصى"
                className="hover:text-primary"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {currentHasDiscount && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rive-surface-2 border border-rive-border px-3 py-1 text-xs text-rive-text">
              <span>{COPY.shopPage.hasDiscount}</span>
              <button
                type="button"
                onClick={() => updateParams({ hasDiscount: "" })}
                aria-label="إزالة عروض فقط"
                className="hover:text-primary"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {currentInStockOnly && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rive-surface-2 border border-rive-border px-3 py-1 text-xs text-rive-text">
              <span>{COPY.shopPage.inStockOnly}</span>
              <button
                type="button"
                onClick={() => updateParams({ inStockOnly: "" })}
                aria-label="إزالة متوفر فقط"
                className="hover:text-primary"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          <button
            type="button"
            onClick={handleClearAll}
            className="text-xs font-semibold text-primary hover:underline ms-2"
          >
            {COPY.shopPage.clearAll}
          </button>
        </div>
      )}

      {/* 5. Filter Drawer (Mobile Bottom Drawer & Desktop Dialog) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          {/* Backdrop */}
          <div className="fixed inset-0 bg-black/40 transition-opacity" onClick={() => setDrawerOpen(false)} />

          {/* Drawer Content */}
          <div className="relative w-full max-w-lg rounded-t-2xl sm:rounded-2xl bg-rive-surface p-6 shadow-xl border border-rive-border z-10 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-rive-border">
              <h2 className="text-lg font-bold text-rive-text">{COPY.shopPage.drawerTitle}</h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="إغلاق"
                className="flex h-11 w-11 items-center justify-center rounded-lg text-rive-text hover:text-primary"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                updateParams({
                  minPrice: String(form.get("minPrice") ?? "").trim(),
                  maxPrice: String(form.get("maxPrice") ?? "").trim(),
                  hasDiscount: form.get("hasDiscount") ? "true" : "",
                  inStockOnly: form.get("inStockOnly") ? "true" : "",
                });
                setDrawerOpen(false);
              }}
              className="flex flex-col gap-6 mt-6"
            >
              {/* Price Range */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-bold text-rive-text">نطاق السعر (جنيه مصري)</label>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="number"
                    name="minPrice"
                    min="0"
                    step="1"
                    defaultValue={currentMinPrice}
                    placeholder={COPY.shopPage.minPrice}
                    aria-label={COPY.shopPage.minPrice}
                    className="rounded-xl border border-rive-border bg-rive-bg px-3 py-2 text-sm text-rive-text placeholder:text-rive-text-soft/50 focus:border-primary focus:outline-none min-h-[44px]"
                  />
                  <input
                    type="number"
                    name="maxPrice"
                    min="0"
                    step="1"
                    defaultValue={currentMaxPrice}
                    placeholder={COPY.shopPage.maxPrice}
                    aria-label={COPY.shopPage.maxPrice}
                    className="rounded-xl border border-rive-border bg-rive-bg px-3 py-2 text-sm text-rive-text placeholder:text-rive-text-soft/50 focus:border-primary focus:outline-none min-h-[44px]"
                  />
                </div>
              </div>

              {/* Checkboxes */}
              <div className="flex flex-col gap-3">
                <label className="flex items-center gap-3 cursor-pointer min-h-[44px]">
                  <input
                    type="checkbox"
                    name="hasDiscount"
                    defaultChecked={currentHasDiscount}
                    className="h-5 w-5 rounded border-rive-border text-primary focus:ring-primary accent-primary"
                  />
                  <span className="text-sm font-medium text-rive-text">{COPY.shopPage.hasDiscount}</span>
                </label>

                <label className="flex items-center gap-3 cursor-pointer min-h-[44px]">
                  <input
                    type="checkbox"
                    name="inStockOnly"
                    defaultChecked={currentInStockOnly}
                    className="h-5 w-5 rounded border-rive-border text-primary focus:ring-primary accent-primary"
                  />
                  <div className="flex flex-col">
                    <span className="text-sm font-medium text-rive-text">{COPY.shopPage.inStockOnly}</span>
                    <span className="text-[11px] text-rive-text-soft">(تصفية محلية على النتائج المعروضة)</span>
                  </div>
                </label>
              </div>

              {/* Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-rive-border">
                <button
                  type="button"
                  onClick={() => {
                    handleClearAll();
                    setDrawerOpen(false);
                  }}
                  className="rounded-xl border border-rive-border px-4 py-2.5 text-sm font-semibold text-rive-text hover:bg-rive-surface-2 transition-colors min-h-[44px]"
                >
                  {COPY.shopPage.clearFilters}
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-primary px-6 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark transition-colors min-h-[44px]"
                >
                  {COPY.shopPage.applyFilters}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
