"use client";

import { useSyncExternalStore } from "react";
import { readConsent, subscribeConsent, type ConsentChoice } from "@/lib/consent";

/** The visitor's ad-tracking choice. On the server and during hydration it is "unset". */
export function useConsent(): ConsentChoice {
  return useSyncExternalStore(subscribeConsent, readConsent, () => "unset" as ConsentChoice);
}
