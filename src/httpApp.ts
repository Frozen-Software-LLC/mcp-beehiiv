import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Express } from "express";
import { requireMcpApiKey } from "./auth.js";
import { createBeehiivClientFromEnv } from "./client.js";
import { createBeehiivMcpServer } from "./server.js";

/** Build the Express app without listening (testable). */
export function createHttpApp(): Express {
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

  return app;
}
