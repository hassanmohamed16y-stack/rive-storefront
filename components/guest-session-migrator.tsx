"use client";

import { useEffect } from "react";
import { migrateLegacyGuestTokens } from "@/lib/guest-legacy";

/** Renders nothing. Moves an older build's localStorage order tokens into the HttpOnly cookie, once (F-06). */
export function GuestSessionMigrator() {
  useEffect(() => {
    void migrateLegacyGuestTokens();
  }, []);
  return null;
}
