import { describe, expect, it } from "vitest";
import { carrierLabel, getOrderProgress } from "../order-progress";

describe("getOrderProgress", () => {
  it("maps the happy path to step positions, with PAID counted as confirmed", () => {
    expect(getOrderProgress("PENDING")).toEqual({ kind: "steps", current: 0 });
    expect(getOrderProgress("CONFIRMED")).toEqual({ kind: "steps", current: 1 });
    expect(getOrderProgress("PAID")).toEqual({ kind: "steps", current: 1 });
    expect(getOrderProgress("PROCESSING")).toEqual({ kind: "steps", current: 2 });
    expect(getOrderProgress("SHIPPED")).toEqual({ kind: "steps", current: 3 });
    expect(getOrderProgress("DELIVERED")).toEqual({ kind: "steps", current: 4 });
  });

  it("shows a stopped state for cancelled, refunded and expired orders", () => {
    expect(getOrderProgress("CANCELLED")).toEqual({ kind: "stopped", label: "تم إلغاء الطلب" });
    expect(getOrderProgress("REFUNDED")).toMatchObject({ kind: "stopped" });
    expect(getOrderProgress("EXPIRED")).toMatchObject({ kind: "stopped" });
  });

  it("returns null for a missing or unknown status", () => {
    expect(getOrderProgress(undefined)).toBeNull();
    expect(getOrderProgress("SOMETHING_NEW")).toBeNull();
  });
});

describe("carrierLabel", () => {
  it("names Bosta in Arabic and leaves other carriers as stored", () => {
    expect(carrierLabel("bosta")).toBe("بوسطة");
    expect(carrierLabel(" Bosta ")).toBe("بوسطة");
    expect(carrierLabel("aramex")).toBe("aramex");
    expect(carrierLabel(null)).toBe("");
  });
});
