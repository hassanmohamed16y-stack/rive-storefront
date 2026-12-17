import type { PublicSiteSettings, SiteSettings } from "@/lib/types";
import { COPY } from "@/lib/copy";

interface AnnouncementBarProps {
  settings: PublicSiteSettings | SiteSettings | null;
}

export function AnnouncementBar({ settings }: AnnouncementBarProps) {
  if (!settings || !settings.freeShippingThreshold) {
    return null;
  }

  // Format amount cleanly
  const rawAmount = settings.freeShippingThreshold;
  const numAmount = Number.parseFloat(rawAmount);
  const formattedAmount = Number.isNaN(numAmount) ? rawAmount : numAmount.toLocaleString("ar-EG");

  return (
    <div className="bg-rive-ink text-rive-gold-soft py-2 px-4 text-center text-xs sm:text-sm">
      {COPY.announcement.freeShipping(formattedAmount)}
    </div>
  );
}
