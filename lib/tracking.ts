import { ApiError, getOrder, trackOrder } from "@/lib/api";
import { isValidEgyptianPhone } from "@/lib/checkout";
import type { OrderDetails } from "@/lib/types";

/**
 * How an order is looked up (S4). The backend's POST /orders/track needs the order number AND the
 * phone, never an empty phone. A guest who placed the order in this browser also holds its access
 * (an HttpOnly cookie, used by the /api/guest gateway; GET /orders/:number accepts the token it adds). Nothing here bypasses the
 * backend's checks: with neither a valid phone nor a token, no request is sent at all.
 */
export type TrackLookupPlan = { kind: "phone"; phone: string } | { kind: "guest" } | { kind: "needs-phone" };

/**
 * `hasAccess`: this browser holds the order's access (an HttpOnly cookie the storefront's /api/guest gateway uses; scripts
 * can only ask whether it exists, F-06).
 */
export function planTrackLookup(phone: string, hasAccess: boolean): TrackLookupPlan {
  const trimmed = phone.trim();
  if (trimmed && isValidEgyptianPhone(trimmed)) return { kind: "phone", phone: trimmed };
  if (hasAccess) return { kind: "guest" };
  return { kind: "needs-phone" };
}

/** The request was not sent: there is no valid phone and no token on this device. */
export const PHONE_REQUIRED = "PHONE_REQUIRED";

export async function lookupOrder(orderNumber: string, phone: string, hasAccess: boolean): Promise<OrderDetails> {
  const plan = planTrackLookup(phone, hasAccess);
  if (plan.kind === "needs-phone") {
    throw new ApiError(400, "A phone number is required to track an order", PHONE_REQUIRED);
  }
  if (plan.kind === "guest") return getOrder(orderNumber);
  try {
    return await trackOrder(orderNumber, plan.phone);
  } catch (error) {
    // The phone did not match (or the request failed): this browser's own access is still a valid proof.
    if (hasAccess) {
      try {
        return await getOrder(orderNumber);
      } catch {
        // keep the original error below
      }
    }
    throw error;
  }
}
