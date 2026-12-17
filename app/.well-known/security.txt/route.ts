import { buildSecurityTxt } from "@/lib/security-txt";

export const dynamic = "force-dynamic";

export function GET(): Response {
  const body = buildSecurityTxt(process.env.SECURITY_CONTACT);
  if (!body) return new Response("Not found", { status: 404 });
  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
