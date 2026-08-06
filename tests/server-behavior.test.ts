import { CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it, vi } from "vitest";
import { BeehiivClient } from "../src/client.js";
import { BEEHIIV_TOOLS } from "../src/generatedTools.js";
import { createBeehiivMcpServer } from "../src/server.js";

type CallResult = {
	isError?: boolean;
	content: Array<{ text: string }>;
};

async function callTool(
	server: ReturnType<typeof createBeehiivMcpServer>,
	name: string,
	args: Record<string, unknown>,
): Promise<CallResult> {
	const handlers = (
		server as unknown as {
			_requestHandlers: Map<string, (req: unknown) => Promise<CallResult>>;
		}
	)._requestHandlers;

	const method = CallToolRequestSchema.shape.method.value;
	const handler =
		handlers.get(method) ??
		handlers.get("tools/call") ??
		[...handlers.entries()].find(([key]) =>
			String(key).includes("tools/call"),
		)?.[1];

	if (!handler) {
		throw new Error(
			`CallTool handler not found; keys=${[...handlers.keys()].join(",")}`,
		);
	}

	return handler({
		method: "tools/call",
		params: { name, arguments: args },
	});
}

describe("createBeehiivMcpServer behavior", () => {
	it("blocks DELETE without confirm by default", async () => {
		const fetchImpl = vi.fn();
		const client = new BeehiivClient({
			apiKey: "k",
			publicationId: "pub_x",
			fetchImpl: fetchImpl as unknown as typeof fetch,
		});
		const deleteTool = BEEHIIV_TOOLS.find((t) => t.method === "DELETE");
		expect(deleteTool).toBeDefined();

		const server = createBeehiivMcpServer(client, {});
		const result = await callTool(server, deleteTool!.name, {});

		expect(result.isError).toBe(true);
		expect(result.content[0].text).toMatch(/confirm:true/i);
		expect(fetchImpl).not.toHaveBeenCalled();
	});

	it("injects default list limit for GET list tools", async () => {
		const fetchImpl = vi.fn(async (url: string) => {
			expect(String(url)).toContain("limit=10");
			return new Response(JSON.stringify({ data: [] }), {
				status: 200,
				headers: { "content-type": "application/json" },
			});
		});
		const client = new BeehiivClient({
			apiKey: "k",
			publicationId: "pub_x",
			fetchImpl: fetchImpl as unknown as typeof fetch,
		});
		const server = createBeehiivMcpServer(client, {});
		const result = await callTool(server, "posts_index", {});
		expect(result.isError).toBeFalsy();
		expect(fetchImpl).toHaveBeenCalledOnce();
	});

	it("accepts confirm as string true for DELETE", async () => {
		const fetchImpl = vi.fn(async () => {
			return new Response(JSON.stringify({ data: {} }), {
				status: 200,
				headers: { "content-type": "application/json" },
			});
		});
		const client = new BeehiivClient({
			apiKey: "k",
			publicationId: "pub_x",
			fetchImpl: fetchImpl as unknown as typeof fetch,
		});
		const deleteTool = BEEHIIV_TOOLS.find(
			(t) =>
				t.method === "DELETE" && t.pathTemplate.includes("{publicationId}"),
		);
		expect(deleteTool).toBeDefined();

		const args: Record<string, unknown> = { confirm: "true" };
		for (const match of deleteTool!.pathTemplate.matchAll(/\{([^}]+)\}/g)) {
			const key = match[1];
			if (key === "publicationId") continue;
			args[key] = `${key}_1`;
		}

		const server = createBeehiivMcpServer(client, {});
		const result = await callTool(server, deleteTool!.name, args);

		expect(result.content[0].text).not.toMatch(/requires confirm:true/i);
		if (!result.isError) {
			expect(fetchImpl).toHaveBeenCalled();
		}
	});

	it("returns path errors as tool errors instead of throwing", async () => {
		const client = new BeehiivClient({
			apiKey: "k",
			fetchImpl: vi.fn() as unknown as typeof fetch,
		});
		const server = createBeehiivMcpServer(client, {});
		const result = await callTool(server, "posts_index", {});
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toMatch(/publicationId/i);
	});
});
