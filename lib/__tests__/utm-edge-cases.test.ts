// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UTM_MAX_AGE_MS, UTM_STORAGE_KEY, captureUtm, isUtmSendingEnabled, loadUtm, parseUtm } from "../utm";

describe("parseUtm", () => {
  it("returns null with no campaign tags, even with other params", () => {
    expect(parseUtm("")).toBeNull();
    expect(parseUtm("?q=shoes&page=2")).toBeNull();
  });

  it("reads the four tags", () => {
    expect(parseUtm("?utm_source=fb&utm_medium=cpc&utm_campaign=eid&utm_content=a")).toEqual({
      utmSource: "fb",
      utmMedium: "cpc",
      utmCampaign: "eid",
      utmContent: "a",
    });
  });

  it("ignores unknown utm_* tags (term, id) so nothing unexpected reaches the API", () => {
    expect(parseUtm("?utm_term=x&utm_id=1")).toBeNull();
  });

  it("strips control characters and trims", () => {
    expect(parseUtm("?utm_source=%0Afb%00%1F%20")).toEqual({ utmSource: "fb" });
    expect(parseUtm("?utm_source=%20%20")).toBeNull();
  });

  it("truncates to 100 / 100 / 150 / 150", () => {
    const long = "a".repeat(500);
    const u = parseUtm(`?utm_source=${long}&utm_medium=${long}&utm_campaign=${long}&utm_content=${long}`)!;
    expect([u.utmSource, u.utmMedium, u.utmCampaign, u.utmContent].map((v) => v!.length)).toEqual([100, 100, 150, 150]);
  });

  it("keeps HTML/script text as plain data (never interpreted here)", () => {
    expect(parseUtm("?utm_source=%3Cscript%3Ealert(1)%3C/script%3E")?.utmSource).toBe("<script>alert(1)</script>");
  });

  it("does not throw on malformed percent-encoding", () => {
    expect(() => parseUtm("?utm_source=%E0%A4%A")).not.toThrow();
  });

  it("uses the first value when a tag repeats", () => {
    expect(parseUtm("?utm_source=a&utm_source=b")).toEqual({ utmSource: "a" });
  });
});

describe("capture / load", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("stores and loads", () => {
    captureUtm("?utm_source=fb", 1_000);
    expect(loadUtm(2_000)).toEqual({ utmSource: "fb" });
  });

  it("last click wins (a new campaign replaces the old one entirely)", () => {
    captureUtm("?utm_source=fb&utm_campaign=old", 1);
    captureUtm("?utm_source=tiktok", 2);
    expect(loadUtm(3)).toEqual({ utmSource: "tiktok" });
  });

  it("a visit with no tags keeps the earlier attribution", () => {
    captureUtm("?utm_source=fb", 1);
    captureUtm("?page=2", 2);
    expect(loadUtm(3)).toEqual({ utmSource: "fb" });
  });

  it("expires after exactly 30 days (day 30 valid, 1ms later gone) and clears storage", () => {
    captureUtm("?utm_source=fb", 0);
    expect(loadUtm(UTM_MAX_AGE_MS)).toEqual({ utmSource: "fb" });
    expect(loadUtm(UTM_MAX_AGE_MS + 1)).toBeNull();
    expect(window.localStorage.getItem(UTM_STORAGE_KEY)).toBeNull();
  });

  it("ignores corrupted or tampered storage", () => {
    window.localStorage.setItem(UTM_STORAGE_KEY, "{not json");
    expect(loadUtm()).toBeNull();
    window.localStorage.setItem(UTM_STORAGE_KEY, JSON.stringify({ utmSource: "x" }));
    expect(loadUtm()).toBeNull();
    window.localStorage.setItem(UTM_STORAGE_KEY, "null");
    expect(loadUtm()).toBeNull();
  });

  it("re-sanitises values read back from storage (tampered long / non-string / control chars)", () => {
    window.localStorage.setItem(
      UTM_STORAGE_KEY,
      JSON.stringify({ capturedAt: Date.now(), utmSource: "a".repeat(999), utmMedium: 42, utmCampaign: "x\u0000y" }),
    );
    const u = loadUtm()!;
    expect(u.utmSource).toHaveLength(100);
    expect(u.utmMedium).toBeUndefined();
    expect(u.utmCampaign).toBe("xy");
  });

  it("survives a storage that throws (private mode / quota)", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(() => captureUtm("?utm_source=fb")).not.toThrow();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(loadUtm()).toBeNull();
  });
});

describe("isUtmSendingEnabled", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("is on only for the exact string 'true'", () => {
    vi.stubEnv("NEXT_PUBLIC_SEND_UTM", "true");
    expect(isUtmSendingEnabled()).toBe(true);
    for (const v of ["", "1", "TRUE", "false"]) {
      vi.stubEnv("NEXT_PUBLIC_SEND_UTM", v);
      expect(isUtmSendingEnabled()).toBe(false);
    }
  });
});
