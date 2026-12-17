/**
 * Random identifiers for orders (idempotency keys). Only a cryptographically secure source is used:
 * `crypto.randomUUID()`, or `crypto.getRandomValues()` (available where randomUUID is not, e.g. on a
 * page that is not a secure context). There is NO Math.random fallback: when neither exists the caller
 * gets SecureRandomUnavailableError and must not send the order.
 */
export class SecureRandomUnavailableError extends Error {
  constructor() {
    super("No secure random source is available in this browser");
    this.name = "SecureRandomUnavailableError";
  }
}

const hex = (n: number) => n.toString(16).padStart(2, "0");

/** RFC 4122 version 4 from 16 random bytes. */
export function uuidFromRandomBytes(bytes: Uint8Array): string {
  if (bytes.length !== 16) throw new Error("A UUID needs exactly 16 random bytes");
  const b = Uint8Array.from(bytes);
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant 10xx
  const h = Array.from(b, hex).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function generateSecureUuid(cryptoSource: Crypto | undefined = globalThis.crypto): string {
  if (cryptoSource && typeof cryptoSource.randomUUID === "function") {
    try {
      return cryptoSource.randomUUID();
    } catch {
      // randomUUID exists but failed (e.g. not a secure context): use getRandomValues below, not the same call again.
    }
  }
  if (cryptoSource && typeof cryptoSource.getRandomValues === "function") {
    try {
      return uuidFromRandomBytes(cryptoSource.getRandomValues(new Uint8Array(16)));
    } catch {
      // fall through to the safe failure
    }
  }
  throw new SecureRandomUnavailableError();
}
