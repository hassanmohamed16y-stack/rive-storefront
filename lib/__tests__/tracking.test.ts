import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { PHONE_REQUIRED, lookupOrder, planTrackLookup } from "../tracking";
import type { OrderDetails } from "../types";

afterEach(() => {
  vi.restoreAllMocks();
});

const order = { orderNumber: "RIV-1", status: "PENDING" } as unknown as OrderDetails;

describe("planTrackLookup (S4)", () => {
  it("a valid phone is used", () => {
    expect(planTrackLookup(" 01012345678 ", false)).toEqual({ kind: "phone", phone: "01012345678" });
    expect(planTrackLookup("+201012345678", true)).toEqual({ kind: "phone", phone: "+201012345678" });
  });

  it("no phone but this browser holds access to the order: the guest route", () => {
    expect(planTrackLookup("", true)).toEqual({ kind: "guest" });
    expect(planTrackLookup("   ", true)).toEqual({ kind: "guest" });
  });

  it("an invalid phone does not count as a phone: guest access if there is one, otherwise the phone is required", () => {
    expect(planTrackLookup("0123", true)).toEqual({ kind: "guest" });
    expect(planTrackLookup("0123", false)).toEqual({ kind: "needs-phone" });
  });

  it("neither phone nor token: the phone is required", () => {
    expect(planTrackLookup("", false)).toEqual({ kind: "needs-phone" });
  });
});

describe("lookupOrder (S4)", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("sends nothing at all when the phone is missing and there is no token", async () => {
    const track = vi.spyOn(api, "trackOrder");
    const get = vi.spyOn(api, "getOrder");
    await expect(lookupOrder("RIV-1", "", false)).rejects.toMatchObject({ status: 400, code: PHONE_REQUIRED });
    expect(track).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it("uses the guest route (never track with an empty phone) when only the browser's access exists", async () => {
    const track = vi.spyOn(api, "trackOrder");
    const get = vi.spyOn(api, "getOrder").mockResolvedValue(order);
    await expect(lookupOrder("RIV-1", "", true)).resolves.toBe(order);
    expect(get).toHaveBeenCalledWith("RIV-1");
    expect(track).not.toHaveBeenCalled();
  });

  it("with a valid phone it tracks with that phone (the existing behaviour)", async () => {
    const track = vi.spyOn(api, "trackOrder").mockResolvedValue(order);
    const get = vi.spyOn(api, "getOrder");
    await expect(lookupOrder("RIV-1", "01012345678", false)).resolves.toBe(order);
    expect(track).toHaveBeenCalledWith("RIV-1", "01012345678");
    expect(get).not.toHaveBeenCalled();
  });

  it("if the phone does not match, this browser's own access is still tried; otherwise the original error is kept", async () => {
    const mismatch = new api.ApiError(404, "not found");
    vi.spyOn(api, "trackOrder").mockRejectedValue(mismatch);
    const get = vi.spyOn(api, "getOrder").mockResolvedValueOnce(order);
    await expect(lookupOrder("RIV-1", "01012345678", true)).resolves.toBe(order);
    get.mockRejectedValueOnce(new api.ApiError(403, "no"));
    await expect(lookupOrder("RIV-1", "01012345678", true)).rejects.toBe(mismatch);
    await expect(lookupOrder("RIV-1", "01012345678", false)).rejects.toBe(mismatch);
  });
});

describe("trackOrder never contacts the server with an empty phone (S4)", () => {
  it.each(["", "   "])("refuses the phone %j before any request", async (phone) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.com");
    await expect(api.trackOrder("RIV-1", phone)).rejects.toMatchObject({ code: "PHONE_REQUIRED", status: 400 });
    await expect(api.trackOrder("  ", "01012345678")).rejects.toMatchObject({ code: "PHONE_REQUIRED" });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends the trimmed order number and phone", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(order), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.com");
    await api.trackOrder(" RIV-1 ", " 01012345678 ");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ orderNumber: "RIV-1", phone: "01012345678" });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});
