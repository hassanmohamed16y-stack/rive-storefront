import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCsp } from "../csp";
import { buildSecurityTxt } from "../security-txt";

function sources(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    if (f === "node_modules" || f === ".next" || f === "__tests__") continue;
    const p = join(dir, f);
    if (statSync(p).isDirectory()) sources(p, out);
    else if (/\.(tsx?|mjs)$/.test(f) && !/\.test\./.test(f)) out.push(p);
  }
  return out;
}

describe("B7 third-party script inventory", () => {
  it("SI-1: the only script origin besides this site is Meta's pixel loader (CSP)", () => {
    const csp = buildCsp({ apiUrl: "https://api.example.test/api/v1", https: true });
    const scriptSrc = csp
      .split(";")
      .map((d) => d.trim())
      .find((d) => d.startsWith("script-src"))!;
    expect(scriptSrc.match(/https?:\/\/[^\s]+/g)).toEqual(["https://connect.facebook.net"]);
  });

  it("SI-2: no source file loads a script or stylesheet from a CDN other than the inventoried one", () => {
    const allowed = new Set(["connect.facebook.net"]);
    const bad: string[] = [];
    for (const dir of ["app", "components", "lib"]) {
      for (const f of sources(dir)) {
        const text = readFileSync(f, "utf8");
        for (const m of text.matchAll(/<(?:script|link)[^>]+(?:src|href)=["'`](https?:)?\/\/([^/"'`]+)/g)) {
          if (!allowed.has(m[2])) bad.push(`${f}: ${m[2]}`);
        }
        for (const m of text.matchAll(/\.src\s*=\s*['"]https?:\/\/([^/'"]+)/g))
          if (!allowed.has(m[1])) bad.push(`${f}: ${m[1]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("SI-3: the pixel loader is the one inventoried script and cannot carry SRI (Meta changes it without notice)", () => {
    const text = readFileSync("components/meta-pixel.tsx", "utf8");
    expect(text).toContain("https://connect.facebook.net/en_US/fbevents.js");
    expect(readFileSync("docs/SCRIPT_INVENTORY.md", "utf8")).toContain("fbevents.js");
  });
});

describe("B7 security.txt", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  it("ST-1: no contact set means no file (404), never a made-up address", () => {
    expect(buildSecurityTxt(undefined, now)).toBeNull();
    expect(buildSecurityTxt("  ", now)).toBeNull();
    expect(buildSecurityTxt("javascript:alert(1)", now)).toBeNull();
    expect(buildSecurityTxt("http://insecure.example", now)).toBeNull();
    expect(buildSecurityTxt("mailto:not an address", now)).toBeNull();
  });
  it("ST-2: a valid contact gives Contact + Expires (180 days) + languages", () => {
    const t = buildSecurityTxt("mailto:sec@example.test", now)!;
    expect(t).toContain("Contact: mailto:sec@example.test\n");
    expect(t).toContain("Expires: 2026-06-30T00:00:00.000Z\n");
    expect(buildSecurityTxt("https://example.test/security", now)).toContain("Contact: https://example.test/security");
  });
  it("ST-3: a contact with a line break cannot inject another field", () => {
    expect(buildSecurityTxt("mailto:a@b.co\nContact: mailto:evil@x.co", now)).toBeNull();
  });
});
