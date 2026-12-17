// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { CheckoutSuccess } from "@/components/checkout-success";
import * as api from "@/lib/api";
import { writeConsent } from "@/lib/consent";
import type { OrderDetails } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(cleanup);
beforeEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
  writeConsent("granted");
});

function order(over: Partial<OrderDetails>): OrderDetails {
  return {
    id: "o1",
    orderNumber: "ORD-7",
    status: "PENDING",
    paymentStatus: "UNPAID",
    paymentMethod: "ONLINE",
    subtotal: "200.00",
    discount: "0.00",
    shippingFee: "0.00",
    codFee: "0.00",
    totalAmount: "200.00",
    shippingCity: "القاهرة",
    items: [],
    ...over,
  } as OrderDetails;
}

function events(fbq: ReturnType<typeof vi.fn>): string[] {
  return fbq.mock.calls.map((c) => `${c[0]}:${c[1]}`);
}

describe("P3-7-S4-5: Meta Purchase only for confirmed payment", () => {
  it("an unpaid card order sends no Purchase", async () => {
    const fbq = vi.fn();
    window.fbq = fbq as never;
    vi.spyOn(api, "getOrder").mockResolvedValue(order({}));
    render(<CheckoutSuccess orderNumber="ORD-7" />);
    await waitFor(() => expect(api.getOrder).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 30));
    expect(events(fbq)).not.toContain("track:Purchase");
  });

  it("COD and transfer orders send the custom 'OrderPlaced' event once, never Purchase", async () => {
    const fbq = vi.fn();
    window.fbq = fbq as never;
    vi.spyOn(api, "getOrder").mockResolvedValue(order({ paymentMethod: "COD" }));
    const { unmount } = render(<CheckoutSuccess orderNumber="ORD-7" />);
    await waitFor(() => expect(events(fbq)).toContain("trackCustom:OrderPlaced"));
    unmount();
    render(<CheckoutSuccess orderNumber="ORD-7" />);
    await new Promise((r) => setTimeout(r, 30));
    expect(events(fbq).filter((e) => e === "trackCustom:OrderPlaced")).toHaveLength(1);
    expect(events(fbq)).not.toContain("track:Purchase");
  });

  it("a paid order sends exactly one Purchase", async () => {
    const fbq = vi.fn();
    window.fbq = fbq as never;
    vi.spyOn(api, "getOrder").mockResolvedValue(order({ paymentStatus: "PAID", status: "PAID" }));
    const { unmount } = render(<CheckoutSuccess orderNumber="ORD-7" />);
    await waitFor(() => expect(events(fbq)).toContain("track:Purchase"));
    unmount();
    render(<CheckoutSuccess orderNumber="ORD-7" />);
    await new Promise((r) => setTimeout(r, 30));
    expect(events(fbq).filter((e) => e === "track:Purchase")).toHaveLength(1);
  });
});
