import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { sha256Hex } from "../sha256";

describe("sha256Hex", () => {
  it.each([
    ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
    ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
    [
      "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    ],
  ])("matches the standard test vector for %j", (input, expected) => {
    expect(sha256Hex(input)).toBe(expected);
  });

  it("matches Node's SHA-256 for many lengths (block edges) and for Arabic text", () => {
    for (const length of [1, 54, 55, 56, 57, 63, 64, 65, 119, 120, 128, 1000]) {
      const input = "x".repeat(length);
      expect(sha256Hex(input), `length ${length}`).toBe(createHash("sha256").update(input).digest("hex"));
    }
    const arabic = "سارة علي — ٥ شارع النيل، القاهرة 🌹";
    expect(sha256Hex(arabic)).toBe(createHash("sha256").update(arabic).digest("hex"));
  });
});
