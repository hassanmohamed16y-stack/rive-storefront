import { handleGuestRequest } from "@/lib/guest-proxy";

// Same-origin gateway for guest order access (F-06). All logic and its tests live in lib/guest-proxy.ts.
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  return handleGuestRequest(request);
}

export function POST(request: Request): Promise<Response> {
  return handleGuestRequest(request);
}
