import { NextResponse, type NextRequest } from "next/server";
import { cspNonceMode, newNonce, nonceCspHeader } from "@/lib/csp";

/**
 * Per-request nonce for the Content-Security-Policy. Does nothing unless the store was built with CSP_NONCE=report or CSP_NONCE=true
 * (see lib/csp.ts and the day-one checklist). With the flag off every request passes through untouched.
 */
export function proxy(request: NextRequest) {
  const mode = cspNonceMode(process.env.CSP_NONCE);
  if (mode === "off") return NextResponse.next();

  const nonce = newNonce();
  const csp = nonceCspHeader(mode, nonce);
  if (!csp) return NextResponse.next();

  // Next reads the nonce from the request's policy header and puts it on its own scripts; the layout reads x-nonce for the pixel snippet.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set(csp.key, csp.value);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(csp.key, csp.value);
  return response;
}

export const config = {
  matcher: [
    {
      // Pages only: not the API gateway, build assets, images or the icon; and not link prefetches (they are not documents).
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
