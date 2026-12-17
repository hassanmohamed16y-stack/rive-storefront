/**
 * Ad-tracking consent. The Meta Pixel is loaded only after the visitor pressed "agree".
 * The choice lives in this browser (localStorage); "unset" means the visitor has not chosen yet.
 */

export type ConsentChoice = "granted" | "denied" | "unset";

export const CONSENT_KEY = "rive_consent";
const CONSENT_EVENT = "rive-consent-change";

export function readConsent(): ConsentChoice {
  try {
    const v = window.localStorage.getItem(CONSENT_KEY);
    return v === "granted" || v === "denied" ? v : "unset";
  } catch {
    // storage blocked: treat as not agreed, so nothing is tracked
    return "unset";
  }
}

export function writeConsent(choice: "granted" | "denied" | "unset"): void {
  try {
    if (choice === "unset") window.localStorage.removeItem(CONSENT_KEY);
    else window.localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    // ignore: the choice then only lasts until the page is reloaded
  }
  window.dispatchEvent(new Event(CONSENT_EVENT));
}

export function subscribeConsent(onChange: () => void): () => void {
  window.addEventListener(CONSENT_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CONSENT_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
