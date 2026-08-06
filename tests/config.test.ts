import { afterEach, describe, expect, it, vi } from "vitest";
import { BeehiivClient } from "../src/client.js";
import {
  allowRawRequestTool,
  packageVersion,
  toolMatchesFilter,
} from "../src/config.js";
import { BEEHIIV_TOOLS } from "../src/generatedTools.js";
import { selectTools } from "../src/server.js";

describe("config helpers", () => {
  it("matches tool name prefixes", () => {
    expect(toolMatchesFilter("posts_index", ["posts"])).toBe(true);
    expect(toolMatchesFilter("subscriptions_create", ["posts"])).toBe(false);
    expect(toolMatchesFilter("posts_index", [])).toBe(true);
  });

  it("reads version from package.json", () => {
    expect(packageVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });
});

describe("selectTools", () => {
  afterEach(() => {
    delete process.env.BEEHIIV_READ_ONLY;
    delete process.env.BEEHIIV_TOOL_FILTER;
  });

  it("filters to GET tools in read-only mode", () => {
    const tools = selectTools(BEEHIIV_TOOLS, { BEEHIIV_READ_ONLY: "true" });
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.every((t) => t.method === "GET")).toBe(true);
    expect(tools.some((t) => t.method !== "GET")).toBe(false);
    expect(tools.length).toBeLessThan(BEEHIIV_TOOLS.length);
  });

  it("filters by resource prefix", () => {
    const tools = selectTools(BEEHIIV_TOOLS, {
      BEEHIIV_TOOL_FILTER: "posts,webhooks",
    });
    expect(
      tools.every(
        (t) => t.name.startsWith("posts_") || t.name.startsWith("webhooks_"),
      ),
    ).toBe(true);
  });
});

describe("allowRawRequestTool", () => {
  it("allows raw by default", () => {
    expect(allowRawRequestTool({})).toBe(true);
  });

  it("disables raw when tool filter is set", () => {
    expect(allowRawRequestTool({ BEEHIIV_TOOL_FILTER: "posts" })).toBe(false);
  });

  it("re-enables raw with BEEHIIV_ALLOW_RAW", () => {
    expect(
      allowRawRequestTool({
        BEEHIIV_TOOL_FILTER: "posts",
        BEEHIIV_ALLOW_RAW: "true",
      }),
    ).toBe(true);
  });
});

describe("BeehiivClient retries", () => {
  it("retries on 429 then succeeds", async () => {
    const sleep = vi.fn(async () => undefined);
    let calls = 0;
    const fetchImpl = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ error: "rate limited" }), {
          status: 429,
          headers: { "retry-after": "0" },
        });
      }
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const client = new BeehiivClient({
      apiKey: "test-key",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      sleepImpl: sleep,
    });

    const result = await client.request({
      method: "GET",
      path: "/publications",
    });
    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledOnce();
  });

  it("strips Authorization from query strings", () => {
    const client = new BeehiivClient({ apiKey: "test-key" });
    expect(client.buildQuery({ Authorization: "secret", limit: 1 })).toBe(
      "?limit=1",
    );
  });
});
