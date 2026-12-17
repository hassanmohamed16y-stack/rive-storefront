/**
 * /.well-known/security.txt (RFC 9116). The contact is the owner's choice (SECURITY_CONTACT, a mailto: or https: address);
 * without it the route answers 404, so the store never publishes a made-up address.
 */
export function buildSecurityTxt(contact: string | undefined, now: Date = new Date()): string | null {
  const c = (contact ?? "").trim();
  if (!/^(mailto:[^\s@]+@[^\s@]+\.[^\s@]+|https:\/\/[^\s]+)$/i.test(c)) return null;
  const expires = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000).toISOString();
  return `Contact: ${c}\nExpires: ${expires}\nPreferred-Languages: ar, en\n`;
}
