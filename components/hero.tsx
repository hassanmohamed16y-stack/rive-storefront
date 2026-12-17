"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Banner } from "@/lib/types";
import { COPY } from "@/lib/copy";
import { StoreImage } from "@/components/store-image";

interface HeroProps {
  banner: Banner | null;
}

type Connection = { saveData?: boolean };

/**
 * Picks the hero video for this screen, or none: phones get the portrait cut,
 * wider screens the landscape one, and visitors who asked for less data or less
 * motion keep the still image.
 */
export function chooseHeroVideo(
  banner: Pick<Banner, "videoUrl" | "mobileVideoUrl">,
  env: { isNarrow: boolean; reducedMotion: boolean; saveData: boolean },
): string | null {
  if (env.reducedMotion || env.saveData) return null;
  const portrait = banner.mobileVideoUrl || null;
  const landscape = banner.videoUrl || null;
  return env.isNarrow ? (portrait ?? landscape) : (landscape ?? portrait);
}

export function Hero({ banner }: HeroProps) {
  const [videoSrc, setVideoSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!banner) return;
    const pick = () =>
      setVideoSrc(
        chooseHeroVideo(banner, {
          isNarrow: window.matchMedia("(max-width: 767px)").matches,
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          saveData: Boolean((navigator as Navigator & { connection?: Connection }).connection?.saveData),
        }),
      );
    pick();
    const mq = window.matchMedia("(max-width: 767px)");
    mq.addEventListener("change", pick);
    return () => mq.removeEventListener("change", pick);
  }, [banner]);

  const title = banner?.titleAr || COPY.hero.title;
  const subtitle = banner?.subtitleAr || COPY.hero.description;
  const href = banner?.linkUrl || "/shop";

  if (!banner) {
    return (
      <section aria-label={COPY.home.heroLabel} className="bg-rive-surface-2 px-5 pb-16 pt-20 sm:px-8 lg:pt-28">
        <div className="mx-auto flex max-w-3xl flex-col items-start gap-6">
          <h1 className="font-display text-4xl leading-[1.35] text-rive-ink sm:text-6xl">{title}</h1>
          <p className="max-w-xl text-base font-light leading-8 text-rive-text-soft sm:text-lg">{subtitle}</p>
          <Link
            href={href}
            className="inline-flex min-h-[48px] items-center bg-rive-ink px-8 text-sm font-medium text-white transition-colors hover:bg-primary"
          >
            {COPY.home.shopNow}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label={COPY.home.heroLabel}
      className="relative isolate flex min-h-[calc(100svh-11rem)] items-end overflow-hidden bg-rive-ink lg:min-h-[calc(100svh-6.5rem)]"
    >
      <StoreImage
        src={banner.imageUrl}
        alt=""
        sizes="100vw"
        priority
        fetchPriority="high"
        className="absolute inset-0 -z-20 h-full w-full object-cover"
      />
      {videoSrc && (
        <video
          key={videoSrc}
          src={videoSrc}
          poster={banner.imageUrl}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          aria-hidden="true"
          data-testid="hero-video"
          className="absolute inset-0 -z-20 h-full w-full object-cover"
        />
      )}
      {/* Only the lower part darkens, so the fabric stays visible above the words. */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 -z-10 h-2/3 bg-gradient-to-t from-rive-ink/80 via-rive-ink/35 to-transparent"
      />

      <div className="mx-auto w-full max-w-7xl px-5 pb-12 sm:px-8 lg:pb-20">
        <div className="flex max-w-xl flex-col items-start gap-5 text-white">
          <h1 className="font-display text-[2.6rem] leading-[1.3] sm:text-6xl lg:text-7xl">{title}</h1>
          <p className="max-w-md text-base font-light leading-8 text-white/85 sm:text-lg">{subtitle}</p>
          <Link
            href={href}
            className="mt-2 inline-flex min-h-[48px] items-center bg-white px-9 text-sm font-medium text-rive-ink transition-colors hover:bg-rive-surface"
          >
            {COPY.home.shopNow}
          </Link>
        </div>
      </div>
    </section>
  );
}
