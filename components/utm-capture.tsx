"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { captureUtm } from "@/lib/utm";

/** Saves ad campaign tags (utm_*) from the landing URL. Renders nothing. */
export function UtmCapture() {
  const pathname = usePathname();
  useEffect(() => {
    captureUtm(window.location.search);
  }, [pathname]);
  return null;
}
