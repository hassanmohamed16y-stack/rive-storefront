// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearIdempotencyKey,
  clearLegacyStoredOrders,
  getOrCreateIdempotencyKey,
  IDEMPOTENCY_STORAGE_KEY,
  loadLegacyStoredOrders,
  ORDERS_STORAGE_KEY,
} from "../orders-storage";

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("legacy stored orders (rive-orders-v1) are read-only leftovers of an older build (F-06)", () => {
  it("the current build exposes no way to WRITE a guest token to browser storage", async () => {
    const mod = await import("../orders-storage");
    expect(Object.keys(mod)).not.toContain("saveStoredOrder");
    expect(Object.keys(mod)).not.toContain("getOrderToken");
  });

  it("returns an empty array when nothing is stored", () => {
    expect(loadLegacyStoredOrders()).toEqual([]);
  });

  it("reads what an older build wrote, ignoring malformed entries and corrupt JSON", () => {
    window.localStorage.setItem(
      ORDERS_STORAGE_KEY,
      JSON.stringify([
        { orderNumber: "RV-1", guestAccessToken: "tok" },
        { orderNumber: "", guestAccessToken: "tok" },
        { orderNumber: "RV-2" },
        null,
        42,
        "x",
      ]),
    );
    expect(loadLegacyStoredOrders()).toEqual([{ orderNumber: "RV-1", guestAccessToken: "tok" }]);
    window.localStorage.setItem(ORDERS_STORAGE_KEY, "{not json");
    expect(loadLegacyStoredOrders()).toEqual([]);
    window.localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify({ a: 1 }));
    expect(loadLegacyStoredOrders()).toEqual([]);
  });

  it("clearLegacyStoredOrders removes the key", () => {
    window.localStorage.setItem(ORDERS_STORAGE_KEY, "[]");
    clearLegacyStoredOrders();
    expect(window.localStorage.getItem(ORDERS_STORAGE_KEY)).toBeNull();
  });
});

describe("idempotency key (S5, S9)", () => {
  const FP_A = "a".repeat(64);
  const FP_B = "b".repeat(64);

  it("creates a UUID and stores it in sessionStorage together with the order fingerprint only", () => {
    const spy = vi.spyOn(crypto, "randomUUID");
    const key = getOrCreateIdempotencyKey(FP_A);
    expect(spy).toHaveBeenCalled();
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    const stored = JSON.parse(window.sessionStorage.getItem(IDEMPOTENCY_STORAGE_KEY) ?? "null");
    expect(stored).toEqual({ key, fingerprint: FP_A });
    spy.mockRestore();
  });

  it("reuses the same key for the same order (a retry, a double click, a lost response)", () => {
    const first = getOrCreateIdempotencyKey(FP_A);
    expect(getOrCreateIdempotencyKey(FP_A)).toBe(first);
    expect(getOrCreateIdempotencyKey(FP_A)).toBe(first);
  });

  it("makes a NEW key when the order changed (basket, quantities, details): an old key is never reused for it", () => {
    const first = getOrCreateIdempotencyKey(FP_A);
    const changed = getOrCreateIdempotencyKey(FP_B);
    expect(changed).not.toBe(first);
    // and the key now belongs to the changed order
    expect(getOrCreateIdempotencyKey(FP_B)).toBe(changed);
  });

  it("going back to an earlier order does not bring back its old key (the first one was replaced)", () => {
    const first = getOrCreateIdempotencyKey(FP_A);
    getOrCreateIdempotencyKey(FP_B);
    expect(getOrCreateIdempotencyKey(FP_A)).not.toBe(first);
  });

  it("resets after success so the next order gets a new key", () => {
    const first = getOrCreateIdempotencyKey(FP_A);
    clearIdempotencyKey();
    expect(window.sessionStorage.getItem(IDEMPOTENCY_STORAGE_KEY)).toBeNull();
    expect(getOrCreateIdempotencyKey(FP_A)).not.toBe(first);
  });

  it("an older stored format (a bare key) or damaged data is not trusted for any order", () => {
    window.sessionStorage.setItem(IDEMPOTENCY_STORAGE_KEY, "0f6c1c1e-9b7a-4a51-8a0e-2f1d3c4b5a69");
    const key = getOrCreateIdempotencyKey(FP_A);
    expect(key).not.toBe("0f6c1c1e-9b7a-4a51-8a0e-2f1d3c4b5a69");
    window.sessionStorage.setItem(IDEMPOTENCY_STORAGE_KEY, "{not json");
    expect(getOrCreateIdempotencyKey(FP_A)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("when storage works, clearing it forgets the key (no stale in-memory copy brings it back)", () => {
    const first = getOrCreateIdempotencyKey(FP_A);
    window.sessionStorage.clear();
    expect(getOrCreateIdempotencyKey(FP_A)).not.toBe(first);
  });

  it("when sessionStorage fails, a retry on the same page still reuses the key (in-memory copy)", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const first = getOrCreateIdempotencyKey(FP_A);
    expect(getOrCreateIdempotencyKey(FP_A)).toBe(first);
    expect(getOrCreateIdempotencyKey(FP_B)).not.toBe(first);
    setItem.mockRestore();
    getItem.mockRestore();
  });

  it("S9: with randomUUID failing it uses getRandomValues (a valid v4 UUID), not the same failing call and never Math.random", () => {
    const randomSpy = vi.spyOn(Math, "random");
    const uuid = vi.spyOn(crypto, "randomUUID").mockImplementation(() => {
      throw new Error("not a secure context");
    });
    const key = getOrCreateIdempotencyKey(FP_A);
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(randomSpy).not.toHaveBeenCalled();
    uuid.mockRestore();
    randomSpy.mockRestore();
  });
});
