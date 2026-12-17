/**
 * P5 (5.3): a LOCAL check of the structured data against the properties Google's documentation requires for each rich result
 * (Product, Organization, BreadcrumbList) plus the JSON-LD basics. It needs no network (the official validators download schema.org
 * or call a Google service). Returns a list of problems; empty = fine.
 */
type Json = Record<string, unknown>;

const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown) => typeof v === "string" && v.trim().length > 0;
const absUrl = (v: unknown) => {
  if (typeof v !== "string") return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
};
const AVAILABILITY = new Set(
  ["InStock", "OutOfStock", "PreOrder", "BackOrder", "Discontinued", "LimitedAvailability", "SoldOut"].map(
    (x) => `https://schema.org/${x}`,
  ),
);

export function validateJsonLd(node: unknown, path = "$"): string[] {
  const problems: string[] = [];
  if (!isObj(node)) return [`${path}: not an object`];
  if (node["@context"] !== "https://schema.org") problems.push(`${path}: @context must be https://schema.org`);
  const type = node["@type"];
  if (type === "Product") {
    if (!text(node.name)) problems.push(`${path}: Product.name is required`);
    const images = node.image;
    if (!(Array.isArray(images) ? images.length > 0 && images.every(absUrl) : absUrl(images)))
      problems.push(`${path}: Product.image must be absolute URL(s)`);
    const offers = node.offers;
    if (!isObj(offers) || offers["@type"] !== "Offer") problems.push(`${path}: Product.offers must be an Offer`);
    else {
      if (typeof offers.price !== "number" || !Number.isFinite(offers.price) || offers.price < 0)
        problems.push(`${path}: Offer.price must be a non-negative number`);
      if (!/^[A-Z]{3}$/.test(String(offers.priceCurrency)))
        problems.push(`${path}: Offer.priceCurrency must be ISO 4217`);
      if (!AVAILABILITY.has(String(offers.availability)))
        problems.push(`${path}: Offer.availability is not a schema.org value`);
      if (!absUrl(offers.url)) problems.push(`${path}: Offer.url must be absolute`);
    }
    if (!absUrl(node.url)) problems.push(`${path}: Product.url must be absolute`);
  } else if (type === "Organization") {
    if (!text(node.name)) problems.push(`${path}: Organization.name is required`);
    if (!absUrl(node.url)) problems.push(`${path}: Organization.url must be absolute`);
    if (node.logo !== undefined && !absUrl(node.logo))
      problems.push(`${path}: Organization.logo must be an absolute URL`);
    if (node.sameAs !== undefined && !(Array.isArray(node.sameAs) && node.sameAs.every(absUrl)))
      problems.push(`${path}: Organization.sameAs must be absolute URLs`);
  } else if (type === "WebSite") {
    if (!text(node.name) || !absUrl(node.url)) problems.push(`${path}: WebSite needs name and an absolute url`);
  } else if (type === "BreadcrumbList") {
    const items = node.itemListElement;
    if (!Array.isArray(items) || items.length < 1) problems.push(`${path}: BreadcrumbList needs itemListElement`);
    else
      items.forEach((it, i) => {
        if (!isObj(it) || it["@type"] !== "ListItem")
          return problems.push(`${path}.itemListElement[${i}]: not a ListItem`);
        if (it.position !== i + 1) problems.push(`${path}.itemListElement[${i}]: position must be ${i + 1}`);
        if (!text(it.name)) problems.push(`${path}.itemListElement[${i}]: name is required`);
        if (!absUrl(it.item)) problems.push(`${path}.itemListElement[${i}]: item must be an absolute URL`);
      });
  } else problems.push(`${path}: unexpected @type ${String(type)}`);
  return problems;
}

/** Every <script type="application/ld+json"> of an HTML page, parsed (a block that is not valid JSON is reported as a problem). */
export function extractJsonLd(html: string): { nodes: unknown[]; problems: string[] } {
  const nodes: unknown[] = [];
  const problems: string[] = [];
  for (const m of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      nodes.push(JSON.parse(m[1]));
    } catch {
      problems.push("a JSON-LD block is not valid JSON");
    }
  }
  return { nodes, problems };
}
