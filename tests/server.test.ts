import { describe, expect, it } from "vitest";
import { BeehiivClient } from "../src/client.js";
import { splitToolArgs } from "../src/server.js";

describe("splitToolArgs", () => {
  const client = new BeehiivClient({
    apiKey: "test-key",
    publicationId: "pub_default",
  });

  const tool = {
    name: "posts_index",
    description: "List posts",
    method: "GET" as const,
    pathTemplate: "/publications/{publicationId}/posts",
    inputSchema: { type: "object", properties: {} },
  };

  it("drops Authorization so it cannot leak into the query string", () => {
    const { path, query } = splitToolArgs(
      tool,
      {
        publicationId: "pub_1",
        Authorization: "Bearer should-not-leak",
        authorization: "also-ignored",
        limit: 5,
      },
      client,
    );

    expect(path).toBe("/publications/pub_1/posts");
    expect(query).toEqual({ limit: 5 });
    expect(query).not.toHaveProperty("Authorization");
    expect(query).not.toHaveProperty("authorization");
  });

  it("uses default publicationId when omitted", () => {
    const { path } = splitToolArgs(tool, { limit: 1 }, client);
    expect(path).toBe("/publications/pub_default/posts");
  });
});
