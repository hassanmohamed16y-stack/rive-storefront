import { describe, expect, it, vi } from "vitest";
import { SecureRandomUnavailableError, generateSecureUuid, uuidFromRandomBytes } from "../secure-id";

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("generateSecureUuid (S9)", () => {
  it("uses crypto.randomUUID when it works", () => {
    const source = { randomUUID: vi.fn(() => "11111111-1111-4111-8111-111111111111") } as unknown as Crypto;
    expect(generateSecureUuid(source)).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("when randomUUID throws it does NOT call it again: it builds a v4 UUID from getRandomValues", () => {
    const randomUUID = vi.fn(() => {
      throw new Error("insecure context");
    });
    const getRandomValues = vi.fn((array: Uint8Array) => {
      array.fill(0xab);
      return array;
    });
    const uuid = generateSecureUuid({ randomUUID, getRandomValues } as unknown as Crypto);
    expect(randomUUID).toHaveBeenCalledTimes(1);
    expect(getRandomValues).toHaveBeenCalledTimes(1);
    expect(uuid).toMatch(V4);
  });

  it("without randomUUID but with getRandomValues it still returns a v4 UUID, and two calls differ for different bytes", () => {
    let seed = 0;
    const getRandomValues = (array: Uint8Array) => {
      for (let i = 0; i < array.length; i += 1) array[i] = (seed += 37) & 0xff;
      return array;
    };
    const a = generateSecureUuid({ getRandomValues } as unknown as Crypto);
    const b = generateSecureUuid({ getRandomValues } as unknown as Crypto);
    expect(a).toMatch(V4);
    expect(b).toMatch(V4);
    expect(a).not.toBe(b);
  });

  it.each([
    ["no crypto object at all", null],
    ["an empty crypto object", {}],
    [
      "getRandomValues that throws",
      {
        getRandomValues: () => {
          throw new Error("no");
        },
      },
    ],
    [
      "randomUUID and getRandomValues both failing",
      {
        randomUUID: () => {
          throw new Error("no");
        },
        getRandomValues: () => {
          throw new Error("no");
        },
      },
    ],
  ])(
    "fails safely with SecureRandomUnavailableError when there is %s, and never uses Math.random",
    (_label, source) => {
      const random = vi.spyOn(Math, "random");
      expect(() => generateSecureUuid(source as unknown as Crypto)).toThrow(SecureRandomUnavailableError);
      expect(random).not.toHaveBeenCalled();
      random.mockRestore();
    },
  );

  it("uuidFromRandomBytes sets the version and variant bits and needs exactly 16 bytes", () => {
    expect(uuidFromRandomBytes(new Uint8Array(16))).toBe("00000000-0000-4000-8000-000000000000");
    expect(uuidFromRandomBytes(new Uint8Array(16).fill(0xff))).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
    expect(() => uuidFromRandomBytes(new Uint8Array(15))).toThrow();
  });
});
