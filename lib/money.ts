/**
 * Money utilities. All arithmetic is done in piasters (integer cents)
 * to avoid floating point errors. API prices are Decimal strings.
 */

const DECIMAL_PATTERN = /^\d+(\.\d{1,2})?$/;

/** Convert a Decimal string (e.g. "199.99") to integer piasters (19999). Returns null if value is null or undefined. */
export function decimalToCents(value: string): number;
export function decimalToCents(value: null | undefined): null;
export function decimalToCents(value: string | null | undefined): number | null;
export function decimalToCents(value: string | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Invalid price: empty or missing value`);
  }
  const trimmed = value.trim();
  if (!DECIMAL_PATTERN.test(trimmed)) {
    throw new Error(`Invalid price: "${value}" is not a valid decimal string`);
  }
  const [pounds, fraction = ""] = trimmed.split(".");
  const cents = Number.parseInt(pounds, 10) * 100 + Number.parseInt(fraction.padEnd(2, "0") || "0", 10);
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`Invalid price: "${value}" is out of range`);
  }
  return cents;
}

function assertCents(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid ${label}: expected a non-negative integer, got ${value}`);
  }
}

/** Sum integer piaster amounts. */
export function addCents(...values: number[]): number {
  return values.reduce((sum, value) => {
    assertCents(value, "amount");
    return sum + value;
  }, 0);
}

/** Multiply an integer piaster amount by an integer quantity. */
export function multiplyCents(cents: number, quantity: number): number {
  assertCents(cents, "amount");
  assertCents(quantity, "quantity");
  const result = cents * quantity;
  if (!Number.isSafeInteger(result)) {
    throw new Error(`Invalid multiplication: result out of range`);
  }
  return result;
}

const EGP_FORMATTER = new Intl.NumberFormat("ar-EG", {
  style: "currency",
  currency: "EGP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Format integer piasters for display in Egyptian pounds with Arabic numerals. */
export function formatEGP(cents: number): string {
  assertCents(cents, "amount");
  return EGP_FORMATTER.format(cents / 100);
}

/**
 * Discount percentage of `price` relative to `compareAtPrice`.
 * Returns null when there is no discount (missing or not higher compareAtPrice).
 */
export function discountPercent(price: string, compareAtPrice: string | null | undefined): number | null {
  const priceCents = decimalToCents(price);
  if (priceCents === null) {
    return null;
  }
  if (compareAtPrice === null || compareAtPrice === undefined) {
    return null;
  }
  const compareCents = decimalToCents(compareAtPrice);
  if (compareCents === null || compareCents <= priceCents || compareCents === 0) {
    return null;
  }
  return Math.round(((compareCents - priceCents) / compareCents) * 100);
}
