// @vitest-environment jsdom
/**
 * F-07: the phone number never appears in a URL, browser history, a console message or the request URL.
 * The lookup is POST /orders/track with the phone in the BODY. These tests go through the real /track form,
 * the real hand-off and the real OrderTracking, with only fetch (and the router's push) replaced.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import TrackPage from "@/app/track/page";
import { OrderTracking } from "@/components/order-tracking";
import * as api from "@/lib/api";
import { MESSAGES } from "@/lib/messages";
import { clearTrackingPhone, peekTrackingPhone, stashTrackingPhone, stripPhoneFromUrl } from "@/lib/tracking-handoff";

const PHONE = "01012345678";
const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const API = "https://api.example.com";
const fetchMock = vi.fn();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const order = {
  id: "ord_1",
  orderNumber: "RIV-1",
  status: "PENDING",
  paymentStatus: "PENDING",
  paymentMethod: "COD",
  subtotal: "100.00",
  discount: "0.00",
  shippingFee: "0.00",
  codFee: "0.00",
  totalAmount: "100.00",
  items: [],
};

const consoleSpies = () =>
  (["log", "info", "warn", "error", "debug"] as const).map((m) =>
    vi.spyOn(console, m).mockImplementation(() => undefined),
  );
const printed = (spies: ReturnType<typeof consoleSpies>) => JSON.stringify(spies.flatMap((s) => s.mock.calls));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", API);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  // F-06: whether this browser holds access to an order is asked of the storefront's own gateway, not of the backend; it is not
  // a tracking request and this file counts the tracking requests.
  vi.spyOn(api, "hasGuestAccess").mockResolvedValue(false);
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  push.mockReset();
  clearTrackingPhone();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("F-07 the tracking phone stays out of URLs, history, logs and request URLs", () => {
  it("/track hands the phone over in memory: the pushed URL has no phone and no query at all", () => {
    const { container } = render(<TrackPage />);
    fireEvent.change(container.querySelector("#orderNumber")!, { target: { value: "RIV-1" } });
    fireEvent.change(container.querySelector("#phone")!, { target: { value: PHONE } });
    fireEvent.submit(container.querySelector("form")!);
    expect(push).toHaveBeenCalledTimes(1);
    const url = String(push.mock.calls[0][0]);
    expect(url).toBe("/orders/RIV-1");
    expect(url).not.toContain(PHONE);
    expect(url).not.toContain("?");
    expect(peekTrackingPhone("RIV-1")).toBe(PHONE); // available for exactly that order
    expect(peekTrackingPhone("RIV-2")).toBe(""); // never for another order
  });

  it("the whole flow: the request URL has no phone, the body has it, history and console never see it", async () => {
    const logs = consoleSpies();
    const pushState = vi.spyOn(window.history, "pushState");
    const replaceState = vi.spyOn(window.history, "replaceState");
    fetchMock.mockResolvedValue(json(order));

    stashTrackingPhone("RIV-1", PHONE); // what /track does just before navigating
    render(<OrderTracking orderNumber="RIV-1" />);
    expect(await screen.findByText(/RIV-1/)).toBeTruthy();

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(`${API}/api/v1/orders/track`);
    expect(String(url)).not.toContain(PHONE);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ orderNumber: "RIV-1", phone: PHONE });

    expect(window.location.href).not.toContain(PHONE);
    expect(window.location.search).toBe("");
    for (const spy of [pushState, replaceState]) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(PHONE);
    }
    expect(printed(logs)).not.toContain(PHONE);
    expect(peekTrackingPhone("RIV-1")).toBe(""); // answered: no longer kept
  });

  it("an error from the server is shown without the phone and nothing is logged with it", async () => {
    const logs = consoleSpies();
    fetchMock.mockResolvedValue(json({ message: "Order not found" }, 404));
    stashTrackingPhone("RIV-1", PHONE);
    render(<OrderTracking orderNumber="RIV-1" />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain(PHONE);
    expect(document.body.textContent).not.toContain(PHONE);
    expect(printed(logs)).not.toContain(PHONE);
    expect(window.location.href).not.toContain(PHONE);
  });

  it("an old link with ?phone= is never used and is removed from the address bar", async () => {
    fetchMock.mockResolvedValue(json(order));
    window.history.replaceState(null, "", `/orders/RIV-1?phone=${PHONE}&x=1`);
    render(<OrderTracking orderNumber="RIV-1" />);
    await screen.findByRole("alert"); // no phone, no token on this device: the phone is asked for
    expect(window.location.href).not.toContain(PHONE);
    expect(window.location.search).toBe("?x=1"); // only the phone parameter is removed
    expect(fetchMock).not.toHaveBeenCalled(); // the URL value is not trusted or used
  });

  it("stripPhoneFromUrl leaves URLs without a phone alone", () => {
    window.history.replaceState(null, "", "/orders/RIV-1?a=b#top");
    const spy = vi.spyOn(window.history, "replaceState");
    stripPhoneFromUrl();
    expect(spy).not.toHaveBeenCalled();
  });

  it("the order page does not read the URL query at all (source check)", () => {
    const source = readFileSync("app/orders/[orderNumber]/page.tsx", "utf8");
    expect(source).not.toMatch(/searchParams/);
    expect(source).not.toMatch(/\bphone\b\s*=/);
    const track = readFileSync("app/track/page.tsx", "utf8");
    expect(track).not.toMatch(/\?phone=/);
    expect(track).not.toMatch(/encodeURIComponent\(trimmedPhone\)/);
  });
});

describe("F-07 valid and invalid tracking requests (Arabic messages kept)", () => {
  it("a valid phone from /track finds the order", async () => {
    fetchMock.mockResolvedValue(json(order));
    stashTrackingPhone("RIV-1", PHONE);
    render(<OrderTracking orderNumber="RIV-1" />);
    expect(await screen.findByText(/RIV-1/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("no phone and no token: asks for the phone and sends nothing", async () => {
    render(<OrderTracking orderNumber="RIV-1" />);
    expect((await screen.findByRole("alert")).textContent).toContain(MESSAGES.phoneRequired.ar);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("an invalid phone typed in the order page's form is refused before any request", async () => {
    const { container } = render(<OrderTracking orderNumber="RIV-1" />);
    const input = (await screen.findByLabelText(/رقم الهاتف المرتبط بالطلب/)) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "0123" } });
    fireEvent.submit(container.querySelector("form")!);
    expect(await screen.findByText(MESSAGES.phoneInvalid.ar)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a phone typed in the order page's form is sent in the body, never in the URL", async () => {
    fetchMock.mockResolvedValue(json(order));
    const { container } = render(<OrderTracking orderNumber="RIV-1" />);
    const input = (await screen.findByLabelText(/رقم الهاتف المرتبط بالطلب/)) as HTMLInputElement;
    fireEvent.change(input, { target: { value: PHONE } });
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).not.toContain(PHONE);
    expect(JSON.parse(init.body).phone).toBe(PHONE);
    expect(window.location.href).not.toContain(PHONE);
  });

  it("a phone that does not match the order gives a clear (Arabic) error, not a crash", async () => {
    fetchMock.mockResolvedValue(json({ message: "Order not found" }, 404));
    stashTrackingPhone("RIV-1", PHONE);
    render(<OrderTracking orderNumber="RIV-1" />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/الطلب غير موجود/);
  });
});
