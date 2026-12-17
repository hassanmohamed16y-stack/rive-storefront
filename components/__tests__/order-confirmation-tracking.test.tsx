// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { OrderSummaryCard } from "@/components/order-view";
import { CheckoutSuccess } from "@/components/checkout-success";
import { OrderTracking } from "@/components/order-tracking";
import * as api from "@/lib/api";
import { orderStatusLabel, ORDER_STATUS_LABELS } from "@/lib/checkout";
import type { OrderDetails, OrderStatus } from "@/lib/types";

// Mock next/navigation
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

afterEach(cleanup);
beforeEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

const mockOrderConfirmation: OrderDetails = {
  id: "ord_1",
  orderNumber: "ORD-1001",
  status: "PENDING",
  paymentStatus: "UNPAID",
  paymentMethod: "COD",
  subtotal: "200.00",
  discount: "20.00",
  shippingFee: "0.00",
  codFee: "10.00",
  totalAmount: "190.00",
  shippingCity: "القاهرة",
  items: [
    {
      quantity: 2,
      unitPrice: "100.00",
      totalPrice: "200.00",
      productVariant: {
        size: "L",
        colorHex: "#000000",
        product: {
          name: "فستان حرير",
          slug: "silk-dress",
        },
      },
    },
  ],
};

const mockOrderTracking: OrderDetails = {
  id: "ord_2",
  orderNumber: "ORD-1002",
  status: "SHIPPED",
  paymentStatus: "PAID",
  paymentMethod: "ONLINE",
  subtotal: "300.00",
  discount: "0.00",
  shippingFee: "40.00",
  codFee: "0.00",
  totalAmount: "340.00",
  carrier: "Bosta",
  trackingNumber: "TRK-999",
  trackingUrl: "https://bosta.co/track/999",
  shippingCity: "الإسكندرية",
  items: [
    {
      productName: "عباية سوداء",
      size: "M",
      quantity: 1,
      price: "300.00",
      unitPrice: "300.00",
      totalPrice: "300.00",
    },
  ],
};

describe("Order Confirmation and Tracking Functionality", () => {
  describe("Order Status Translation & Card Display", () => {
    it("translates all status enum values correctly", () => {
      const expectedMappings: Record<OrderStatus, string> = {
        PENDING: "قيد المراجعة",
        CONFIRMED: "تم التأكيد",
        PROCESSING: "قيد التجهيز",
        PAID: "مدفوع",
        SHIPPED: "تم الشحن",
        DELIVERED: "تم التسليم",
        CANCELLED: "ملغي",
        REFUNDED: "تم الاسترداد",
        EXPIRED: "منتهي",
      };

      for (const [enumVal, label] of Object.entries(expectedMappings)) {
        expect(ORDER_STATUS_LABELS[enumVal as OrderStatus]).toBe(label);
        expect(orderStatusLabel(enumVal)).toBe(label);
      }
    });

    it("displays raw text for unknown status values and never empty cell", () => {
      expect(orderStatusLabel("CUSTOM_STATUS")).toBe("CUSTOM_STATUS");
    });

    it("renders OrderSummaryCard with status label, free shipping text, and discount", () => {
      render(<OrderSummaryCard order={mockOrderConfirmation} />);

      expect(screen.getByTestId("order-status").textContent).toBe("قيد المراجعة");
      expect(screen.getByText("شحن مجاني")).toBeTruthy();
      expect(screen.getByText("الخصم")).toBeTruthy();
    });

    it("renders carrier, tracking number and tracking url only when present", () => {
      const { rerender } = render(<OrderSummaryCard order={mockOrderConfirmation} />);
      expect(screen.queryByText(/معلومات الشحن/)).toBeNull();

      rerender(<OrderSummaryCard order={mockOrderTracking} />);
      expect(screen.getByText(/معلومات الشحن/)).toBeTruthy();
      expect(screen.getByText(/شركة الشحن: بوسطة/)).toBeTruthy();
      expect(screen.getByText(/TRK-999/)).toBeTruthy();
      expect(screen.getByText("تتبعي الشحنة")).toBeTruthy();
    });

    it("never renders a non-http(s) tracking link (javascript: / data:), only the carrier and number", () => {
      for (const evil of ["javascript:alert(document.cookie)", "data:text/html,<script>alert(1)</script>"]) {
        const { unmount } = render(<OrderSummaryCard order={{ ...mockOrderTracking, trackingUrl: evil }} />);
        expect(screen.queryByText("تتبعي الشحنة")).toBeNull();
        expect(document.querySelector('a[href^="javascript:"], a[href^="data:"]')).toBeNull();
        expect(screen.getByText(/TRK-999/)).toBeTruthy();
        unmount();
      }
    });
  });

  describe("Checkout Confirmation Page", () => {
    it("reads items[].productVariant.product.name and productVariant.size on confirmation page", async () => {
      vi.spyOn(api, "getOrder").mockResolvedValue(mockOrderConfirmation);

      render(<CheckoutSuccess orderNumber="ORD-1001" />);

      await waitFor(() => {
        expect(screen.getByText("فستان حرير")).toBeTruthy();
        expect(screen.getByText("المقاس: L")).toBeTruthy();
      });
    });
  });

  describe("Order Tracking Page", () => {
    it("uses trackOrder API with { orderNumber, phone } and renders items[].productName and size", async () => {
      vi.spyOn(api, "hasGuestAccess").mockResolvedValue(false);
      const trackSpy = vi.spyOn(api, "trackOrder").mockResolvedValue(mockOrderTracking);

      render(<OrderTracking orderNumber="ORD-1002" initialPhone="01012345678" />);

      await waitFor(() => {
        expect(trackSpy).toHaveBeenCalledWith("ORD-1002", "01012345678");
        expect(screen.getByText("عباية سوداء")).toBeTruthy();
        expect(screen.getByText("المقاس: M")).toBeTruthy();
      });
    });
  });
});
