import Link from "next/link";
import { Sparkles, Heart, ShieldCheck } from "lucide-react";
import { COPY } from "@/lib/copy";
import { pageMetadata } from "@/lib/seo-meta";

export const metadata = pageMetadata({
  title: "من نحن",
  description: "تعرّف على قصة RIVÉ وقيمنا في ملابس البيت واللانجري.",
  path: "/about",
});

export const revalidate = 3600;

const pillarIcons = [Sparkles, Heart, ShieldCheck];

export default function AboutPage() {
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-10 px-4 py-12 sm:px-6 lg:px-8">
      {/* Hero Header */}
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="text-xs font-bold tracking-widest text-primary uppercase">{COPY.about.eyebrow}</span>
        <h1 className="text-2xl sm:text-3xl font-bold text-rive-text">{COPY.about.title}</h1>
        <p className="mt-2 text-sm sm:text-base text-rive-text-soft leading-relaxed max-w-2xl">{COPY.about.intro}</p>
      </div>

      {/* Philosophy Section */}
      <div className="rounded-2xl border border-rive-border bg-rive-surface p-6 sm:p-8 text-center flex flex-col items-center gap-3 shadow-xs">
        <h2 className="text-lg font-bold text-primary">{COPY.about.philosophyTitle}</h2>
        <p className="text-sm text-rive-text-soft leading-relaxed max-w-2xl">{COPY.about.philosophyBody}</p>
      </div>

      {/* 3 Value Cards */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        {COPY.about.pillars.map((pillar, idx) => {
          const Icon = pillarIcons[idx % pillarIcons.length];
          return (
            <div
              key={pillar.title}
              className="flex flex-col gap-3 rounded-2xl border border-rive-border bg-rive-surface p-6 text-right shadow-xs transition-colors hover:border-primary/40"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="text-sm font-bold text-rive-text">{pillar.title}</h3>
              <p className="text-xs text-rive-text-soft leading-relaxed">{pillar.description}</p>
            </div>
          );
        })}
      </div>

      {/* CTA to Shop */}
      <div className="flex flex-col items-center justify-center gap-4 pt-4 border-t border-rive-border text-center">
        <p className="text-sm font-medium text-rive-text-soft">استكشفي تشكيلتنا المصنوعة بكل حب</p>
        <Link
          href="/shop"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-8 py-3 text-sm font-bold text-white transition-colors hover:bg-primary-dark"
        >
          تسوّقي التشكيلة
        </Link>
      </div>
    </main>
  );
}
