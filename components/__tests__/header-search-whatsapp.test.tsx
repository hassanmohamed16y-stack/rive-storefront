// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/components/cart-context", () => ({
  useCart: () => ({ count: 0, openCart: vi.fn() }),
}));

vi.mock("@/components/cart-drawer", () => ({
  CartDrawer: () => null,
}));

import { Header } from "@/components/header";
import { WhatsappFloat } from "@/components/whatsapp-float";

afterEach(() => {
  cleanup();
  push.mockClear();
});

describe("Header search", () => {
  it("opens the search bar and navigates to /shop?search=", () => {
    render(<Header settings={null} categories={[]} />);
    expect(screen.queryByRole("search")).toBeNull();

    fireEvent.click(screen.getByLabelText("افتح البحث"));
    const input = screen.getByRole("searchbox");
    fireEvent.change(input, { target: { value: "  حسم  " } });
    fireEvent.submit(screen.getByRole("search"));

    expect(push).toHaveBeenCalledWith(`/shop?search=${encodeURIComponent("حسم")}`);
  });

  it("does not navigate on an empty search", () => {
    render(<Header settings={null} categories={[]} />);
    fireEvent.click(screen.getByLabelText("افتح البحث"));
    fireEvent.submit(screen.getByRole("search"));
    expect(push).not.toHaveBeenCalled();
  });
});

describe("WhatsappFloat", () => {
  it("renders a wa.me link with the cleaned number", () => {
    render(<WhatsappFloat whatsappNumber="+20 101 234 5678" />);
    const link = screen.getByLabelText("تواصلي معنا على واتساب") as HTMLAnchorElement;
    expect(link.href.startsWith("https://wa.me/201012345678?text=")).toBe(true);
    expect(link.rel).toContain("noopener");
  });

  it("renders nothing when no number is configured", () => {
    const { container } = render(<WhatsappFloat whatsappNumber={null} />);
    expect(container.innerHTML).toBe("");
  });
});
