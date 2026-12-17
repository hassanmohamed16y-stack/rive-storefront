// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import TrackPage from "@/app/track/page";
import { MESSAGES } from "@/lib/messages";
import * as api from "@/lib/api";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(cleanup);
beforeEach(() => {
  window.localStorage.clear();
  push.mockReset();
  vi.restoreAllMocks();
  // whether THIS browser holds access to the order is asked of the storefront's gateway (HttpOnly cookie, F-06)
  vi.spyOn(api, "hasGuestAccess").mockResolvedValue(false);
});

async function submit(orderNumber: string, phone: string) {
  const { container } = render(<TrackPage />);
  fireEvent.change(container.querySelector("#orderNumber")!, { target: { value: orderNumber } });
  fireEvent.change(container.querySelector("#phone")!, { target: { value: phone } });
  fireEvent.submit(container.querySelector("form")!);
  // the submit handler is async (it may ask the gateway whether this browser has access to the order): each test waits for
  // its own expected outcome with waitFor / findBy, never for a fixed time (a fixed wait was flaky under CPU load)
}

describe("/track form (S4)", () => {
  it("an order number without a phone, for an order not placed in this browser: the phone is required, nothing is opened", async () => {
    await submit("RIV-1", "");
    expect((await screen.findByRole("alert")).textContent).toContain(MESSAGES.phoneRequired.ar);
    expect(push).not.toHaveBeenCalled();
  });

  it("an invalid phone is refused with a message", async () => {
    await submit("RIV-1", "0123");
    expect((await screen.findByRole("alert")).textContent).toContain(MESSAGES.phoneInvalid.ar);
    expect(push).not.toHaveBeenCalled();
  });

  it("a valid phone opens the order with that phone", async () => {
    await submit("RIV-1", "01012345678");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/orders/RIV-1")); // the phone is NOT in the URL (F-07)
  });

  it("an order placed in this browser can be opened without a phone (the gateway holds its access)", async () => {
    vi.spyOn(api, "hasGuestAccess").mockResolvedValue(true);
    await submit("RIV-1", "");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/orders/RIV-1"));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
