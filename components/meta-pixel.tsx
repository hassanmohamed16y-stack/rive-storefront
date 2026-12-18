"use client";

import { useEffect } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { track, validPixelId } from "@/lib/pixel";
import { useConsent } from "./use-consent";

/** Loads the Meta Pixel when the dashboard has a Pixel ID AND the visitor agreed; counts each page view. */
export function MetaPixel({ pixelId, nonce }: { pixelId?: string | null; nonce?: string }) {
  const allowed = useConsent() === "granted";
  const id = allowed ? validPixelId(pixelId) : null;
  const pathname = usePathname();

  useEffect(() => {
    if (id) track("PageView");
  }, [id, pathname]);

  if (!id) return null;
  // The id is digits only (validPixelId), so it is safe inside the snippet.
  return (
    <Script id="meta-pixel" strategy="afterInteractive" nonce={nonce}>
      {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${id}');fbq('track','PageView');`}
    </Script>
  );
}
