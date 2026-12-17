/**
 * Ad attribution (UTM) for the AI agent's cost-per-order reports.
 *
 * - On every page load the store reads utm_source / utm_medium / utm_campaign
 *   / utm_content from the URL and, if any is present, saves them (last
 *   click wins) in localStorage "rive-utm-v1" for 30 days.
 * - At checkout they are added to POST /orders only when
 *   NEXT_PUBLIC_SEND_UTM=true, because the backend rejects unknown fields
 *   until its UTM update is deployed.
 *
 * Only after the visitor agreed to tracking (cookie banner). Only the four campaign tags are kept. No personal data, no cookies.
 */

export const UTM_STORAGE_KEY = "rive-utm-v1";
export const UTM_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export interface Utm {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
}

interface StoredUtm extends Utm {
  capturedAt: number;
}

const PARAMS: [keyof Utm, string, number][] = [
  ["utmSource", "utm_source", 100],
  ["utmMedium", "utm_medium", 100],
  ["utmCampaign", "utm_campaign", 150],
  ["utmContent", "utm_content", 150],
];

function clean(value: string | null, max: number): string | undefined {
  if (!value) return undefined;
  const v = value
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
  return v || undefined;
}

/** Pure: extracts UTM tags from a query string ("?utm_source=..."). */
export function parseUtm(search: string): Utm | null {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search);
  } catch {
    return null;
  }
  const utm: Utm = {};
  for (const [key, param, max] of PARAMS) {
    const v = clean(params.get(param), max);
    if (v) utm[key] = v;
  }
  return Object.keys(utm).length ? utm : null;
}

/** Saves UTM tags from the current URL, if any. Safe on the server and with storage errors. */
export function captureUtm(search: string, now = Date.now()): void {
  if (typeof window === "undefined") return;
  const utm = parseUtm(search);
  if (!utm) return;
  try {
    const stored: StoredUtm = { ...utm, capturedAt: now };
    window.localStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Storage full / blocked: attribution is best-effort only.
  }
}

/** Removes any saved tags (the visitor refused tracking). */
export function clearUtm(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(UTM_STORAGE_KEY);
  } catch {
    // storage blocked: nothing was saved
  }
}

/** Returns the saved tags if they are younger than 30 days. */
export function loadUtm(now = Date.now()): Utm | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(UTM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredUtm>;
    if (typeof parsed?.capturedAt !== "number" || now - parsed.capturedAt > UTM_MAX_AGE_MS) {
      window.localStorage.removeItem(UTM_STORAGE_KEY);
      return null;
    }
    const utm: Utm = {};
    for (const [key, , max] of PARAMS) {
      const v = typeof parsed[key] === "string" ? clean(parsed[key] as string, max) : undefined;
      if (v) utm[key] = v;
    }
    return Object.keys(utm).length ? utm : null;
  } catch {
    return null;
  }
}

/** UTM is sent with orders only after the backend accepts it. */
export function isUtmSendingEnabled(): boolean {
  return process.env.NEXT_PUBLIC_SEND_UTM === "true";
}
