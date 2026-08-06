import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { assertMcpApiKeyConfigured, requireMcpApiKey } from "./auth.js";
import { createBeehiivClientFromEnv } from "./client.js";
import { createBeehiivMcpServer } from "./server.js";

try {
	assertMcpApiKeyConfigured();
} catch (error) {
	console.error(
		"[mcp-beehiiv]",
		error instanceof Error ? error.message : error,
	);
	process.exit(1);
}

const app = createMcpExpressApp({ host: "0.0.0.0" });

app.get("/health", (_req, res) => {
	res.json({ ok: true, service: "mcp-beehiiv" });
});

app.post("/mcp", requireMcpApiKey, async (req, res) => {
	const client = createBeehiivClientFromEnv();
	const server = createBeehiivMcpServer(client);

	try {
		const transport = new StreamableHTTPServerTransport({
			sessionIdGenerator: undefined,
		});
		await server.connect(transport);
		await transport.handleRequest(req, res, req.body);
		res.on("close", () => {
			void transport.close();
			void server.close();
		});
	} catch (error) {
		console.error("[mcp-beehiiv] MCP request error:", error);
		if (!res.headersSent) {
			res.status(500).json({
				jsonrpc: "2.0",
				error: { code: -32603, message: "Internal server error" },
				id: null,
			});
		}
	}
});

const port = Number(process.env.PORT ?? 8080);

app.listen(port, "0.0.0.0", (error?: Error) => {
	if (error) {
		console.error("[mcp-beehiiv] failed to start HTTP server:", error);
		process.exit(1);
	}
	console.log(`[mcp-beehiiv] Streamable HTTP MCP listening on :${port}/mcp`);
});

process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));
