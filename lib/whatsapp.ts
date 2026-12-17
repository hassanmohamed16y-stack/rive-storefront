export function cleanPhoneNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const clean = phone.replace(/[^\d]/g, "");
  return clean || null;
}

export function buildWhatsappUrl(phone: string | null | undefined, text?: string): string | null {
  const clean = cleanPhoneNumber(phone);
  if (!clean) return null;
  const query = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${clean}${query}`;
}
