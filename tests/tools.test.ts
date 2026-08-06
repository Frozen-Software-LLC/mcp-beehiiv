import { describe, expect, it } from "vitest";
import { BeehiivClient } from "../src/client.js";
import { BEEHIIV_TOOLS } from "../src/generatedTools.js";
import { splitToolArgs } from "../src/server.js";

describe("generated tools", () => {
	it("includes core read/write endpoints", () => {
		const names = new Set(BEEHIIV_TOOLS.map((t) => t.name));
		expect(names.has("publications_index")).toBe(true);
		expect(names.has("posts_create")).toBe(true);
		expect(names.has("segments_create")).toBe(true);
		expect(names.has("subscriptions_create")).toBe(true);
		expect(names.has("webhooks_create")).toBe(true);
	});

	it("has unique tool names", () => {
		const names = BEEHIIV_TOOLS.map((t) => t.name);
		expect(new Set(names).size).toBe(names.length);
	});

	it("types path IDs as strings (resolved $ref)", () => {
		const posts = BEEHIIV_TOOLS.find((t) => t.name === "posts_index");
		expect(posts).toBeDefined();
		const props = posts!.inputSchema.properties as Record<
			string,
			{ type?: string }
		>;
		expect(props.publicationId?.type).toBe("string");
	});

	it("does not expose Authorization as a tool argument", () => {
		for (const tool of BEEHIIV_TOOLS) {
			const props = (tool.inputSchema.properties ?? {}) as Record<
				string,
				unknown
			>;
			const required = (tool.inputSchema.required ?? []) as string[];
			expect(props).not.toHaveProperty("Authorization");
			expect(required).not.toContain("Authorization");
		}
	});

	it("keeps publicationId optional so BEEHIIV_PUBLICATION_ID can supply it", () => {
		const posts = BEEHIIV_TOOLS.find((t) => t.name === "posts_index");
		expect(posts).toBeDefined();
		const required = (posts!.inputSchema.required ?? []) as string[];
		expect(required).not.toContain("publicationId");
		expect(posts!.inputSchema.properties).toHaveProperty("publicationId");
	});

	it("adds confirm to DELETE tools and improves descriptions", () => {
		const deletes = BEEHIIV_TOOLS.filter((t) => t.method === "DELETE");
		expect(deletes.length).toBeGreaterThan(0);
		for (const tool of deletes) {
			const props = tool.inputSchema.properties as Record<string, unknown>;
			const required = (tool.inputSchema.required ?? []) as string[];
			expect(props).toHaveProperty("confirm");
			expect(required).toContain("confirm");
			expect(tool.description).toMatch(/Destructive delete/i);
		}

		const create = BEEHIIV_TOOLS.find((t) => t.name === "posts_create");
		expect(create?.description).toMatch(/\[POST /);
		expect(create?.description).not.toMatch(/OAuth Scope/i);
	});
});

describe("splitToolArgs confirm stripping", () => {
	it("does not forward confirm into the query string", () => {
		const client = new BeehiivClient({ apiKey: "k", publicationId: "pub_x" });
		const tool = {
			name: "demo_delete",
			description: "demo",
			method: "DELETE" as const,
			pathTemplate: "/publications/{publicationId}/posts/{postId}",
			inputSchema: {
				type: "object",
				properties: {
					postId: { type: "string" },
					confirm: { type: "boolean" },
				},
				required: ["postId", "confirm"],
			},
		};
		const { path, query } = splitToolArgs(
			tool,
			{ postId: "post_1", confirm: true, Authorization: "nope", limit: 1 },
			client,
		);
		expect(path).toBe("/publications/pub_x/posts/post_1");
		expect(query).toEqual({ limit: 1 });
		expect(query).not.toHaveProperty("confirm");
		expect(query).not.toHaveProperty("Authorization");
	});
});
