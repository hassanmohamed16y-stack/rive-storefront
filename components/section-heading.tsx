import Link from "next/link";

interface SectionHeadingProps {
  title: string;
  href?: string;
  linkLabel?: string;
}

/** Section title in the display face, with an optional quiet "view all" link on the far side. */
export function SectionHeading({ title, href, linkLabel }: SectionHeadingProps) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <h2 className="font-display text-3xl leading-snug text-rive-ink sm:text-4xl">{title}</h2>
      {href && linkLabel && (
        <Link
          href={href}
          className="shrink-0 border-b border-rive-gold/60 pb-0.5 text-sm text-rive-text-soft transition-colors hover:border-primary hover:text-primary"
        >
          {linkLabel}
        </Link>
      )}
    </div>
  );
}
