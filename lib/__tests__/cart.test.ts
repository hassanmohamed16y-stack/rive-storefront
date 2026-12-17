import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addItem,
  CART_STORAGE_KEY,
  type Cart,
  type CartItem,
  clear,
  emptyCart,
  itemCount,
  loadCart,
  MAX_QUANTITY,
  meetsMinimum,
  removeItem,
  saveCart,
  setQuantity,
  shippingProgress,
  subtotalCents,
} from "../cart";

function makeItem(overrides: Partial<CartItem> = {}): Omit<CartItem, "quantity"> {
  return {
    variantId: "v1",
    productId: "p1",
    slug: "summer-dress",
    name: "فستان صيفي",
    imageUrl: "https://res.cloudinary.com/demo/image.jpg",
    size: "M",
    colorHex: "#6F4E37",
    unitPriceCents: 19999,
    maxStock: 10,
    ...overrides,
  };
}

describe("addItem", () => {
  it("adds a new item with the given quantity", () => {
    const cart = addItem(emptyCart(), makeItem(), 2);
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].quantity).toBe(2);
  });

  it("defaults quantity to 1", () => {
    const cart = addItem(emptyCart(), makeItem());
    expect(cart.items[0].quantity).toBe(1);
  });

  it("increases quantity for the same variant instead of duplicating", () => {
    let cart = addItem(emptyCart(), makeItem(), 2);
    cart = addItem(cart, makeItem(), 3);
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].quantity).toBe(5);
  });

  it("clamps quantity to maxStock", () => {
    const cart = addItem(emptyCart(), makeItem({ maxStock: 3 }), 5);
    expect(cart.items[0].quantity).toBe(3);
  });

  it("clamps quantity to the global maximum of 50", () => {
    const cart = addItem(emptyCart(), makeItem({ maxStock: 100 }), 99);
    expect(cart.items[0].quantity).toBe(MAX_QUANTITY);
  });

  it("clamps quantity to at least 1", () => {
    const cart = addItem(emptyCart(), makeItem(), 0);
    expect(cart.items[0].quantity).toBe(1);
  });

  it("does not mutate the original cart", () => {
    const original = emptyCart();
    addItem(original, makeItem());
    expect(original.items).toHaveLength(0);
  });
});

describe("setQuantity", () => {
  it("sets the quantity of an existing item", () => {
    let cart = addItem(emptyCart(), makeItem());
    cart = setQuantity(cart, "v1", 4);
    expect(cart.items[0].quantity).toBe(4);
  });

  it("clamps to maxStock and the global maximum", () => {
    let cart = addItem(emptyCart(), makeItem({ maxStock: 3 }));
    expect(setQuantity(cart, "v1", 10).items[0].quantity).toBe(3);
    cart = addItem(emptyCart(), makeItem({ maxStock: 100 }));
    expect(setQuantity(cart, "v1", 60).items[0].quantity).toBe(MAX_QUANTITY);
  });

  it("clamps to a minimum of 1", () => {
    const cart = addItem(emptyCart(), makeItem());
    expect(setQuantity(cart, "v1", 0).items[0].quantity).toBe(1);
    expect(setQuantity(cart, "v1", -5).items[0].quantity).toBe(1);
  });

  it("ignores unknown variants", () => {
    const cart = addItem(emptyCart(), makeItem());
    expect(setQuantity(cart, "unknown", 5)).toEqual(cart);
  });
});

describe("removeItem / clear", () => {
  it("removes an item by variantId", () => {
    let cart = addItem(emptyCart(), makeItem());
    cart = addItem(cart, makeItem({ variantId: "v2" }));
    cart = removeItem(cart, "v1");
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].variantId).toBe("v2");
  });

  it("clear returns an empty cart", () => {
    expect(clear().items).toHaveLength(0);
  });
});

describe("totals", () => {
  it("subtotalCents sums unit price times quantity", () => {
    let cart = addItem(emptyCart(), makeItem({ unitPriceCents: 1000 }), 2);
    cart = addItem(cart, makeItem({ variantId: "v2", unitPriceCents: 500 }), 3);
    expect(subtotalCents(cart)).toBe(3500);
  });

  it("itemCount sums quantities", () => {
    let cart = addItem(emptyCart(), makeItem(), 2);
    cart = addItem(cart, makeItem({ variantId: "v2" }), 3);
    expect(itemCount(cart)).toBe(5);
  });

  it("returns 0 for an empty cart", () => {
    expect(subtotalCents(emptyCart())).toBe(0);
    expect(itemCount(emptyCart())).toBe(0);
  });
});

describe("shippingProgress", () => {
  it("reports progress towards free shipping", () => {
    const progress = shippingProgress(5000, 10000);
    expect(progress.percent).toBe(50);
    expect(progress.remainingCents).toBe(5000);
    expect(progress.reached).toBe(false);
  });

  it("caps at 100% when the threshold is reached", () => {
    const progress = shippingProgress(15000, 10000);
    expect(progress.percent).toBe(100);
    expect(progress.remainingCents).toBe(0);
    expect(progress.reached).toBe(true);
  });

  it("treats a non-positive threshold as already reached", () => {
    expect(shippingProgress(0, 0).reached).toBe(true);
  });
});

describe("meetsMinimum", () => {
  it("compares the subtotal with the minimum order amount", () => {
    expect(meetsMinimum(5000, 10000)).toBe(false);
    expect(meetsMinimum(10000, 10000)).toBe(true);
    expect(meetsMinimum(15000, 10000)).toBe(true);
  });
});

describe("localStorage persistence", () => {
  const store = new Map<string, string>();
  const localStorageMock = {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store.set(key, value);
    }),
  };

  beforeEach(() => {
    store.clear();
    localStorageMock.getItem.mockClear();
    localStorageMock.setItem.mockClear();
    vi.stubGlobal("window", { localStorage: localStorageMock });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("round-trips a cart through save and load", () => {
    const cart = addItem(emptyCart(), makeItem(), 2);
    saveCart(cart);
    expect(localStorageMock.setItem).toHaveBeenCalledWith(CART_STORAGE_KEY, JSON.stringify(cart));
    expect(loadCart()).toEqual(cart);
  });

  it("returns an empty cart when nothing is stored", () => {
    expect(loadCart()).toEqual(emptyCart());
  });

  it("returns an empty cart on corrupt JSON", () => {
    store.set(CART_STORAGE_KEY, "{not json");
    expect(loadCart()).toEqual(emptyCart());
  });

  it("returns an empty cart when the stored shape is wrong", () => {
    store.set(CART_STORAGE_KEY, JSON.stringify({ items: "nope" }));
    expect(loadCart()).toEqual(emptyCart());
    store.set(CART_STORAGE_KEY, JSON.stringify([1, 2, 3]));
    expect(loadCart()).toEqual(emptyCart());
  });

  it("drops malformed items but keeps valid ones", () => {
    const valid: CartItem = { ...makeItem(), quantity: 1 };
    store.set(CART_STORAGE_KEY, JSON.stringify({ items: [valid, { variantId: 42 }] }));
    expect(loadCart().items).toEqual([valid]);
  });

  it("does not crash when localStorage throws", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("denied");
        },
        setItem: () => {
          throw new Error("denied");
        },
      },
    });
    expect(loadCart()).toEqual(emptyCart());
    expect(() => saveCart(emptyCart())).not.toThrow();
  });

  it("works on the server without crashing (no window)", () => {
    vi.unstubAllGlobals();
    const cart: Cart = addItem(emptyCart(), makeItem());
    expect(loadCart()).toEqual(emptyCart());
    expect(() => saveCart(cart)).not.toThrow();
  });
});

describe("STORE-CART-01: a variant without a colour must not vanish from the cart", () => {
  const item = {
    variantId: "v1",
    productId: "p1",
    slug: "s",
    name: "n",
    imageUrl: "",
    size: "S",
    unitPriceCents: 50000,
    quantity: 1,
    maxStock: 5,
  };
  const withStorage = (stored: unknown) => {
    const store = { getItem: () => JSON.stringify(stored), setItem: () => undefined, removeItem: () => undefined };
    vi.stubGlobal("window", { localStorage: store });
  };
  afterEach(() => vi.unstubAllGlobals());

  it("an item stored with colorHex null is kept and read back with an empty colour", () => {
    withStorage({ items: [{ ...item, colorHex: null }] });
    const cart = loadCart();
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].colorHex).toBe("");
  });

  it("an item with a real colour is unchanged, and a malformed colour (number) is still rejected", () => {
    withStorage({
      items: [
        { ...item, colorHex: "#aabbcc" },
        { ...item, variantId: "v2", colorHex: 5 },
      ],
    });
    expect(loadCart().items.map((i) => [i.variantId, i.colorHex])).toEqual([["v1", "#aabbcc"]]);
  });
});
