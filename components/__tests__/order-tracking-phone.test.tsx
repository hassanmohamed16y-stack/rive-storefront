// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OrderTracking } from "@/components/order-tracking";
import * as api from "@/lib/api";
import { MESSAGES } from "@/lib/messages";
import type { OrderDetails } from "@/lib/types";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(cleanup);
beforeEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.spyOn(api, "hasGuestAccess").mockResolvedValue(false);
  push.mockReset();
});

const order = {
  id: "ord_1",
  orderNumber: "ORD-1",
  status: "PENDING",
  paymentStatus: "PENDING",
  paymentMethod: "COD",
  subtotal: "100.00",
  discount: "0.00",
  shippingFee: "0.00",
  codFee: "0.00",
  totalAmount: "100.00",
  items: [],
} as unknown as OrderDetails;

describe("OrderTracking without a phone (S4)", () => {
  it("no phone and no access in this browser: asks for the phone and sends NO request", async () => {
    const track = vi.spyOn(api, "trackOrder");
    const get = vi.spyOn(api, "getOrder");
    render(<OrderTracking orderNumber="ORD-1" />);
    expect((await screen.findByRole("alert")).textContent).toContain(MESSAGES.phoneRequired.ar);
    expect(track).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/رقم الهاتف المرتبط بالطلب/)).toBeTruthy();
  });

  it("no phone but this browser placed the order: uses its access (the gateway adds the token), never an empty phone", async () => {
    vi.spyOn(api, "hasGuestAccess").mockResolvedValue(true);
    const track = vi.spyOn(api, "trackOrder");
    const get = vi.spyOn(api, "getOrder").mockResolvedValue(order);
    render(<OrderTracking orderNumber="ORD-1" />);
    await waitFor(() => expect(get).toHaveBeenCalledWith("ORD-1"));
    expect(track).not.toHaveBeenCalled();
    expect(await screen.findByText(/ORD-1/)).toBeTruthy();
  });

  it("with a phone in the address it tracks with that phone (the existing behaviour)", async () => {
    const track = vi.spyOn(api, "trackOrder").mockResolvedValue(order);
    render(<OrderTracking orderNumber="ORD-1" initialPhone="01012345678" />);
    await waitFor(() => expect(track).toHaveBeenCalledWith("ORD-1", "01012345678"));
  });

  it("submitting the phone form empty or invalid shows a message and sends nothing", async () => {
    const track = vi.spyOn(api, "trackOrder").mockResolvedValue(order);
    const { container } = render(<OrderTracking orderNumber="ORD-1" />);
    const input = (await screen.findByLabelText(/رقم الهاتف المرتبط بالطلب/)) as HTMLInputElement;
    const form = container.querySelector("form")!;

    fireEvent.submit(form);
    expect(await screen.findByText(MESSAGES.phoneRequired.ar)).toBeTruthy();

    fireEvent.change(input, { target: { value: "0123" } });
    fireEvent.submit(form);
    expect(await screen.findByText(MESSAGES.phoneInvalid.ar)).toBeTruthy();
    expect(track).not.toHaveBeenCalled();
  });

  it("a valid phone from the form is sent trimmed", async () => {
    const track = vi.spyOn(api, "trackOrder").mockResolvedValue(order);
    const { container } = render(<OrderTracking orderNumber="ORD-1" />);
    const input = (await screen.findByLabelText(/رقم الهاتف المرتبط بالطلب/)) as HTMLInputElement;
    fireEvent.change(input, { target: { value: " 01012345678 " } });
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(track).toHaveBeenCalledWith("ORD-1", "01012345678"));
  });

  it("this browser can forget its access to the order: the button calls the gateway (no token), then hides the order actions", async () => {
    vi.spyOn(api, "hasGuestAccess").mockResolvedValue(true);
    vi.spyOn(api, "getOrder").mockResolvedValue({ ...order, status: "PENDING" } as OrderDetails);
    const forget = vi.spyOn(api, "forgetGuestAccess").mockResolvedValue({ cleared: 1, remaining: 0 });
    render(<OrderTracking orderNumber="ORD-1" />);
    fireEvent.click(await screen.findByTestId("forget-guest-access"));
    await waitFor(() => expect(forget).toHaveBeenCalledWith("ORD-1"));
    await waitFor(() => expect(screen.queryByTestId("forget-guest-access")).toBeNull());
    expect(screen.queryByText("إلغاء الطلب")).toBeNull();
  });

  it("a failed forget keeps the access and says so", async () => {
    vi.spyOn(api, "hasGuestAccess").mockResolvedValue(true);
    vi.spyOn(api, "getOrder").mockResolvedValue({ ...order, status: "PENDING" } as OrderDetails);
    vi.spyOn(api, "forgetGuestAccess").mockRejectedValue(new Error("offline"));
    render(<OrderTracking orderNumber="ORD-1" />);
    fireEvent.click(await screen.findByTestId("forget-guest-access"));
    expect(await screen.findByText(/تعذر حذف الوصول/)).toBeTruthy();
    expect(screen.getByTestId("forget-guest-access")).toBeTruthy();
  });
});
