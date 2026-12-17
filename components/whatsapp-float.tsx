import { MessageCircle } from "lucide-react";
import { COPY } from "@/lib/copy";
import { buildWhatsappUrl } from "@/lib/whatsapp";

interface WhatsappFloatProps {
  whatsappNumber?: string | null;
}

/** Floating WhatsApp button. Renders nothing when no number is configured. */
export function WhatsappFloat({ whatsappNumber }: WhatsappFloatProps) {
  const url = buildWhatsappUrl(whatsappNumber, COPY.whatsappFloat.message);
  if (!url) return null;

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={COPY.whatsappFloat.label}
      className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-4 lg:bottom-6 lg:left-6 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-primary"
    >
      <MessageCircle className="h-6 w-6" />
    </a>
  );
}
