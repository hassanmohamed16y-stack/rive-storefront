import { describe, expect, it, vi } from "vitest";
import type { Page } from "@playwright/test";
import { installWriteGuard } from "../write-guard";

type Route = ReturnType<typeof fakeRoute>;
function fakeRoute(method: string, url: string) {
  return {
    request: () => ({ method: () => method, url: () => url }),
    abort: vi.fn(async () => undefined),
    continue: vi.fn(async () => undefined),
  };
}

async function setup(mode: "block-writes-to" | "allow-writes-only-to", hosts: string[]) {
  let handler: ((route: Route) => Promise<void>) | undefined;
  const page = { route: async (_p: string, h: typeof handler) => void (handler = h) } as unknown as Page;
  const violations = await installWriteGuard(page, { mode, hosts });
  return {
    violations,
    run: async (method: string, url: string) => {
      const route = fakeRoute(method, url);
      await handler!(route);
      return route;
    },
  };
}

describe("write guard: block-writes-to (read-only suite)", () => {
  it("lets GET/HEAD/OPTIONS through", async () => {
    const { violations, run } = await setup("block-writes-to", ["api.test"]);
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      const route = await run(method, "https://api.test/api/v1/products");
      expect(route.continue).toHaveBeenCalled();
    }
    expect(violations).toEqual([]);
  });

  it("blocks and records every write to the listed hosts, whatever scheme, port or case", async () => {
    const { violations, run } = await setup("block-writes-to", ["api.test"]);
    for (const url of ["https://api.test/a", "http://api.test:8080/a", "https://API.TEST./a"]) {
      const route = await run("POST", url);
      expect(route.abort).toHaveBeenCalledWith("blockedbyclient");
    }
    expect(violations).toHaveLength(3);
  });

  it("ignores writes to other hosts (analytics beacons)", async () => {
    const { violations, run } = await setup("block-writes-to", ["api.test"]);
    const route = await run("POST", "https://analytics.example.test/collect");
    expect(route.continue).toHaveBeenCalled();
    expect(violations).toEqual([]);
  });
});

describe("write guard: allow-writes-only-to (order suite)", () => {
  it("allows writes to the declared hosts only; any other host is blocked and recorded", async () => {
    const { violations, run } = await setup("allow-writes-only-to", ["staging-api.test"]);
    expect((await run("POST", "https://staging-api.test/api/v1/orders")).continue).toHaveBeenCalled();
    const blocked = await run("POST", "https://api.production.test/api/v1/orders");
    expect(blocked.abort).toHaveBeenCalledWith("blockedbyclient");
    expect(violations).toEqual(["POST api.production.test/api/v1/orders"]);
  });

  it("never blocks reads", async () => {
    const { violations, run } = await setup("allow-writes-only-to", ["staging-api.test"]);
    expect((await run("GET", "https://anywhere.test/x")).continue).toHaveBeenCalled();
    expect(violations).toEqual([]);
  });
});
