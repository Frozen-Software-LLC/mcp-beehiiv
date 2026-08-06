import { describe, expect, it } from "vitest";
import { BEEHIIV_TOOLS } from "../src/generatedTools.js";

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
});
