// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CART_STORAGE_KEY, type CartItem } from "@/lib/cart";
import { CartProvider } from "@/components/cart-context";
import { CartView } from "@/components/cart-view";
import { CheckoutForm } from "@/components/checkout-form";
import { buildWhatsappUrl, cleanPhoneNumber } from "@/lib/whatsapp";
import ContactPage from "@/app/contact/page";
import * as api from "@/lib/api";
import type { PublicSiteSettings, ShippingZone } from "@/lib/types";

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

const mockItem: CartItem = {
  variantId: "v1",
  productId: "p1",
  slug: "silk-pyjama",
  name: "بيجاما حرير",
  imageUrl: "https://res.cloudinary.com/demo/image/upload/dress.jpg",
  size: "M",
  colorHex: "#7F3B3B",
  unitPriceCents: 20000,
  quantity: 2,
  maxStock: 5,
};

function seedCart(items: CartItem[]) {
  window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items }));
}

const dummyZones: ShippingZone[] = [{ id: "z1", cityLabel: "القاهرة", price: "50.00", estimatedDays: 2 }];

const mockPublicSettings: PublicSiteSettings = {
  storeName: "RIVÉ",
  logoUrl: null,
  phone: "01012345678",
  whatsappNumber: "01012345678",
  instagramUrl: null,
  facebookUrl: null,
  tiktokUrl: null,
  isMaintenanceMode: false,
  minimumOrderAmount: "100.00",
  freeShippingThreshold: "500.00",
  codEnabled: true,
  codFee: "15.00",
  codMaxAmount: "1000.00",
  email: "contact@rive.eg",
  businessHours: null,
  address: null,
};

describe("Storefront Phase C Redesign Tests", () => {
  describe("Free Shipping Progress Bar", () => {
    it("hides progress bar when freeShippingThresholdCents is null", () => {
      seedCart([mockItem]);
      render(
        <CartProvider>
          <CartView freeShippingThresholdCents={null} minimumOrderAmountCents={10000} />
        </CartProvider>,
      );
      expect(screen.queryByRole("progressbar")).toBeNull();
    });

    it("displays remaining amount when below threshold", () => {
      seedCart([{ ...mockItem, unitPriceCents: 15000, quantity: 1 }]); // 150 EGP subtotal
      render(
        <CartProvider>
          <CartView freeShippingThresholdCents={50000} minimumOrderAmountCents={10000} />
        </CartProvider>,
      );
      const progressbar = screen.getByRole("progressbar");
      expect(progressbar).toBeTruthy();
      expect(progressbar.getAttribute("aria-valuenow")).toBe("30");
      expect(screen.getByText(/باقي/)).toBeTruthy();
    });

    it("displays success message when subtotal reaches or exceeds threshold", () => {
      seedCart([{ ...mockItem, unitPriceCents: 60000, quantity: 1 }]); // 600 EGP subtotal
      render(
        <CartProvider>
          <CartView freeShippingThresholdCents={50000} minimumOrderAmountCents={10000} />
        </CartProvider>,
      );
      const progressbar = screen.getByRole("progressbar");
      expect(progressbar.getAttribute("aria-valuenow")).toBe("100");
      expect(screen.getByText(/تهانينا! شحنكِ مجاني/)).toBeTruthy();
    });
  });

  describe("Minimum Order Amount Warning", () => {
    it("shows minimum order alert when subtotal is below minimumOrderAmountCents", () => {
      seedCart([{ ...mockItem, unitPriceCents: 5000, quantity: 1 }]); // 50 EGP
      render(
        <CartProvider>
          <CartView freeShippingThresholdCents={100000} minimumOrderAmountCents={20000} />
        </CartProvider>,
      );
      const alerts = screen.getAllByRole("alert");
      expect(alerts.some((a) => a.textContent?.includes("الحد الأدنى للطلب"))).toBe(true);
    });
  });

  describe("COD Options & Restrictions", () => {
    it("hides COD option when codEnabled is false", () => {
      seedCart([mockItem]);
      render(
        <CartProvider>
          <CheckoutForm
            zones={dummyZones}
            codEnabled={false}
            codFeeCents={1500}
            codMaxAmountCents={null}
            freeShippingThresholdCents={100000}
            minimumOrderAmountCents={10000}
          />
        </CartProvider>,
      );
      expect(screen.queryByText("الدفع عند الاستلام")).toBeNull();
    });

    it("displays COD fee when codFeeCents > 0 and cod is enabled", () => {
      seedCart([mockItem]);
      render(
        <CartProvider>
          <CheckoutForm
            zones={dummyZones}
            codEnabled={true}
            codFeeCents={2500} // +25 EGP
            codMaxAmountCents={null}
            freeShippingThresholdCents={100000}
            minimumOrderAmountCents={10000}
            paymentOptions={{ card: true, instapay: false, vodafoneCash: false }}
          />
        </CartProvider>,
      );
      expect(screen.getByText("الدفع عند الاستلام")).toBeTruthy();
      // the fee is in the option label and, once cash on delivery is chosen, also in the note above the button
      expect(screen.getAllByText((content) => content.includes("25") || content.includes("٢٥")).length).toBeGreaterThan(
        0,
      );
    });

    it("disables COD option with Arabic reason when total exceeds codMaxAmountCents", () => {
      seedCart([{ ...mockItem, unitPriceCents: 100000, quantity: 1 }]); // 1000 EGP
      render(
        <CartProvider>
          <CheckoutForm
            zones={dummyZones}
            codEnabled={true}
            codFeeCents={1500}
            codMaxAmountCents={50000} // 500 EGP limit
            freeShippingThresholdCents={1000000}
            minimumOrderAmountCents={10000}
            paymentOptions={{ card: true, instapay: false, vodafoneCash: false }}
          />
        </CartProvider>,
      );
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toMatch(/الدفع عند الاستلام/);
    });
  });

  describe("WhatsApp Link Builder Helper", () => {
    it("cleans non-digit characters from phone numbers correctly", () => {
      expect(cleanPhoneNumber("+20 101 234 5678")).toBe("201012345678");
      expect(cleanPhoneNumber("010-1234-5678")).toBe("01012345678");
      expect(cleanPhoneNumber(null)).toBeNull();
      expect(cleanPhoneNumber("")).toBeNull();
    });

    it("builds wa.me URL with encoded pre-filled text", () => {
      const msg = "طلب رقم #1001";
      const url = buildWhatsappUrl("+201012345678", msg);
      expect(url).toBe(`https://wa.me/201012345678?text=${encodeURIComponent(msg)}`);
    });

    it("returns null when phone number is null or empty", () => {
      expect(buildWhatsappUrl(null, "test")).toBeNull();
      expect(buildWhatsappUrl("", "test")).toBeNull();
      expect(buildWhatsappUrl(undefined, "test")).toBeNull();
    });
  });

  describe("Contact Page Cards Hiding When Null", () => {
    it("hides address and business hours cards when those values are null", async () => {
      vi.spyOn(api, "getPublicSiteSettings").mockResolvedValue({
        ...mockPublicSettings,
        address: null,
        businessHours: null,
      });

      const jsx = await ContactPage();
      render(jsx);

      expect(screen.getByTestId("contact-card-phone")).toBeTruthy();
      expect(screen.getByTestId("contact-card-email")).toBeTruthy();
      expect(screen.queryByTestId("contact-card-address")).toBeNull();
      expect(screen.queryByTestId("contact-card-hours")).toBeNull();
    });

    it("renders quiet empty state when all contact details are null", async () => {
      vi.spyOn(api, "getPublicSiteSettings").mockResolvedValue({
        ...mockPublicSettings,
        phone: null,
        whatsappNumber: null,
        email: null,
        businessHours: null,
        address: null,
        instagramUrl: null,
        facebookUrl: null,
        tiktokUrl: null,
      });

      const jsx = await ContactPage();
      render(jsx);

      expect(screen.getByText("لا تتوفر معلومات تواصل حالياً. يمكنكِ تصفح منتجاتنا في المتجر.")).toBeTruthy();
      expect(screen.queryByTestId("contact-card-phone")).toBeNull();
      expect(screen.queryByTestId("contact-card-email")).toBeNull();
    });
  });
});
