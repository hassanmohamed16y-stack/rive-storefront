// @vitest-environment jsdom
// F-06 / N-3: existing sessions keep working: tokens an older build kept in localStorage move into the HttpOnly cookie, and a token
// leaves this browser only when its OWN verdict is settled.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import { migrateLegacyGuestTokens } from "../guest-legacy";
import { ORDERS_STORAGE_KEY } from "../orders-storage";

const T = (c: string) => c.repeat(64);
const store = (orders: Array<[string, string]>) =>
  window.localStorage.setItem(
    ORDERS_STORAGE_KEY,
    JSON.stringify(orders.map(([orderNumber, c]) => ({ orderNumber, guestAccessToken: T(c) }))),
  );
const remaining = () =>
  (JSON.parse(window.localStorage.getItem(ORDERS_STORAGE_KEY) ?? "[]") as Array<{ orderNumber: string }>).map(
    (o) => o.orderNumber,
  );
const verdicts = (v: Record<string, api.LegacyImportVerdict>) =>
  Object.entries(v).map(([orderNumber, status]) => ({ orderNumber, status }));

beforeEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});
afterEach(() => vi.restoreAllMocks());

describe("migrateLegacyGuestTokens", () => {
  it("M-01 nothing stored: nothing sent", async () => {
    const send = vi.spyOn(api, "importLegacyGuestTokens");
    expect(await migrateLegacyGuestTokens()).toBe("nothing");
    expect(send).not.toHaveBeenCalled();
  });

  it("M-02 every token imported: the key is removed and no token remains in browser storage", async () => {
    store([
      ["RV-1", "t"],
      ["RV-2", "u"],
    ]);
    const send = vi
      .spyOn(api, "importLegacyGuestTokens")
      .mockResolvedValue(verdicts({ "RV-1": "imported", "RV-2": "imported" }));
    expect(await migrateLegacyGuestTokens()).toBe("migrated");
    expect(send).toHaveBeenCalledWith([
      { orderNumber: "RV-1", token: T("t") },
      { orderNumber: "RV-2", token: T("u") },
    ]);
    expect(window.localStorage.getItem(ORDERS_STORAGE_KEY)).toBeNull();
    expect(JSON.stringify({ ...window.localStorage })).not.toContain(T("t"));
  });

  it.each(["rejected", "dropped"] as const)(
    "M-03 a %s token is settled for good: it leaves the browser",
    async (status) => {
      store([["RV-1", "t"]]);
      vi.spyOn(api, "importLegacyGuestTokens").mockResolvedValue(verdicts({ "RV-1": status }));
      expect(await migrateLegacyGuestTokens()).toBe("migrated");
      expect(window.localStorage.getItem(ORDERS_STORAGE_KEY)).toBeNull();
    },
  );

  it("M-04 a deferred token (429 / 5xx / timeout at the backend) STAYS, the settled ones leave, and the next visit retries only the rest", async () => {
    store([
      ["RV-1", "t"],
      ["RV-2", "u"],
      ["RV-3", "v"],
    ]);
    const send = vi
      .spyOn(api, "importLegacyGuestTokens")
      .mockResolvedValue(verdicts({ "RV-1": "imported", "RV-2": "deferred", "RV-3": "rejected" }));
    expect(await migrateLegacyGuestTokens()).toBe("partial");
    expect(remaining()).toEqual(["RV-2"]);
    expect(JSON.parse(window.localStorage.getItem(ORDERS_STORAGE_KEY)!)[0].guestAccessToken).toBe(T("u")); // the token itself is intact
    send.mockResolvedValue(verdicts({ "RV-2": "imported" }));
    expect(await migrateLegacyGuestTokens()).toBe("migrated");
    expect(send).toHaveBeenLastCalledWith([{ orderNumber: "RV-2", token: T("u") }]);
    expect(window.localStorage.getItem(ORDERS_STORAGE_KEY)).toBeNull();
  });

  it("M-05 the whole gateway call failing (offline, 500, 429, timeout) loses nothing", async () => {
    store([
      ["RV-1", "t"],
      ["RV-2", "u"],
    ]);
    const raw = window.localStorage.getItem(ORDERS_STORAGE_KEY);
    for (const error of [
      new TypeError("offline"),
      new api.ApiError(500, "x"),
      new api.ApiError(429, "x"),
      new api.ApiError(408, "timeout"),
    ]) {
      vi.spyOn(api, "importLegacyGuestTokens").mockRejectedValueOnce(error);
      expect(await migrateLegacyGuestTokens()).toBe("retry-later");
      expect(window.localStorage.getItem(ORDERS_STORAGE_KEY)).toBe(raw);
    }
  });

  it("M-06 an answer that does not mention an entry never removes it (only an explicit settled verdict does)", async () => {
    store([
      ["RV-1", "t"],
      ["RV-2", "u"],
    ]);
    vi.spyOn(api, "importLegacyGuestTokens").mockResolvedValue(verdicts({ "RV-1": "imported" }));
    expect(await migrateLegacyGuestTokens()).toBe("partial");
    expect(remaining()).toEqual(["RV-2"]);
  });

  it("M-07 closing the browser in the middle is safe: the key only changes after the answer, so the next visit starts from the same tokens", async () => {
    store([["RV-1", "t"]]);
    const before = window.localStorage.getItem(ORDERS_STORAGE_KEY);
    let release!: (v: api.LegacyImportVerdict) => void;
    vi.spyOn(api, "importLegacyGuestTokens").mockImplementation(
      () =>
        new Promise((res) => {
          release = (status) => res(verdicts({ "RV-1": status }));
        }),
    );
    const running = migrateLegacyGuestTokens();
    expect(window.localStorage.getItem(ORDERS_STORAGE_KEY)).toBe(before); // still intact while the request is in flight
    release("imported");
    await running;
  });

  it("M-08 unusable leftovers (corrupt JSON) are removed without a request", async () => {
    window.localStorage.setItem(ORDERS_STORAGE_KEY, "{broken");
    const send = vi.spyOn(api, "importLegacyGuestTokens");
    expect(await migrateLegacyGuestTokens()).toBe("nothing");
    expect(send).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(ORDERS_STORAGE_KEY)).toBeNull();
  });
});
