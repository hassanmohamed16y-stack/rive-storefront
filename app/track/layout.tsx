import { pageMetadata } from "@/lib/seo-meta";

export const metadata = pageMetadata({ title: "تتبع الطلب", path: "/track", noindex: true });

export default function TrackLayout({ children }: { children: React.ReactNode }) {
  return children;
}
