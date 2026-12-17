import { getPublicSiteSettings } from "@/lib/api";
import type { PublicSiteSettings } from "@/lib/types";

/**
 * P3-7 / S4-7: settings only decide "maintenance mode" and a few extras on catalogue pages. If the request
 * fails, the page must still render (only an explicit isMaintenanceMode=true shows the maintenance page).
 */
export async function getSettingsOrNull(): Promise<PublicSiteSettings | null> {
  try {
    return await getPublicSiteSettings();
  } catch {
    return null;
  }
}
