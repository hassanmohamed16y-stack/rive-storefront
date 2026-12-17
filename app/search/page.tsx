import { redirect } from "next/navigation";
import { pageMetadata } from "@/lib/seo-meta";

export const metadata = pageMetadata({ title: "البحث", path: "/search", noindex: true });

interface SearchPageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

/** /search?q=term → /shop?search=term (the shop page already handles search). */
export default async function SearchPage({ searchParams }: SearchPageProps) {
  const params = await searchParams;
  const raw = params.q ?? params.search;
  const term = (Array.isArray(raw) ? raw[0] : raw)?.trim();
  redirect(term ? `/shop?search=${encodeURIComponent(term)}` : "/shop");
}
