import { timingSafeEqual } from "node:crypto";

import { CATALOG_TAG } from "./catalog-tag";

export { CATALOG_TAG };

export interface RevalidateDeps {
  revalidateTag: (tag: string, profile: "max") => void;
  revalidatePath: (path: string, type: "layout") => void;
}

function sameSecret(given: string | null, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * POST /api/revalidate: the backend calls it after an admin edits the catalog, so the cached pages are rebuilt now instead of after the
 * 60 s timer. Authenticated by the shared secret REVALIDATE_SECRET (constant-time compare). Without that variable the route is closed.
 * It never reads a body and never takes a path from the caller: nobody can make it purge arbitrary things or probe for anything.
 */
export function handleRevalidate(
  request: Request,
  deps: RevalidateDeps,
  secret = process.env.REVALIDATE_SECRET,
): Response {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  if (!secret || secret.length < 16) return new Response(null, { status: 404 });
  if (!sameSecret(request.headers.get("x-revalidate-secret"), secret)) return new Response(null, { status: 401 });
  deps.revalidateTag(CATALOG_TAG, "max");
  deps.revalidatePath("/", "layout");
  return Response.json({ revalidated: true }, { headers: { "cache-control": "no-store" } });
}
