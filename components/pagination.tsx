import Link from "next/link";
import type { PaginationMeta } from "@/lib/types";

interface PaginationProps {
  meta: PaginationMeta;
  searchParams: Record<string, string>;
  basePath?: string;
}

function pageHref(basePath: string, searchParams: Record<string, string>, page: number): string {
  const params = new URLSearchParams(searchParams);
  if (page > 1) params.set("page", String(page));
  else params.delete("page");
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export function Pagination({ meta, searchParams, basePath = "/shop" }: PaginationProps) {
  if (meta.totalPages <= 1) return null;
  const prev = meta.page > 1 ? meta.page - 1 : null;
  const next = meta.page < meta.totalPages ? meta.page + 1 : null;

  return (
    <nav aria-label="الصفحات" className="flex items-center justify-center gap-4 py-6">
      {prev !== null ? (
        <Link
          href={pageHref(basePath, searchParams, prev)}
          className="flex min-h-[44px] items-center justify-center rounded-xl border border-rive-border bg-rive-surface px-5 py-2 text-sm font-semibold text-rive-text hover:border-primary transition-colors"
        >
          السابق
        </Link>
      ) : (
        <span className="flex min-h-[44px] items-center justify-center rounded-xl border border-rive-border bg-rive-surface/50 px-5 py-2 text-sm font-semibold text-rive-text-soft/40 cursor-not-allowed">
          السابق
        </span>
      )}

      <span className="text-sm font-medium text-rive-text-soft">
        صفحة {meta.page} من {meta.totalPages}
      </span>

      {next !== null ? (
        <Link
          href={pageHref(basePath, searchParams, next)}
          className="flex min-h-[44px] items-center justify-center rounded-xl border border-rive-border bg-rive-surface px-5 py-2 text-sm font-semibold text-rive-text hover:border-primary transition-colors"
        >
          التالي
        </Link>
      ) : (
        <span className="flex min-h-[44px] items-center justify-center rounded-xl border border-rive-border bg-rive-surface/50 px-5 py-2 text-sm font-semibold text-rive-text-soft/40 cursor-not-allowed">
          التالي
        </span>
      )}
    </nav>
  );
}
