import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHttpApp } from "../src/httpApp.js";

async function listen(app: ReturnType<typeof createHttpApp>): Promise<{
  baseUrl: string;
  server: Server;
}> {
  const server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as AddressInfo;
  return { baseUrl: `http://127.0.0.1:${addr.port}`, server };
}

async function closeServer(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

describe("HTTP MCP app", () => {
  beforeEach(() => {
    process.env.MCP_API_KEY = "test-mcp-key";
    process.env.BEEHIIV_API_KEY = "test-beehiiv-key";
  });

  afterEach(() => {
    delete process.env.MCP_API_KEY;
    delete process.env.BEEHIIV_API_KEY;
    delete process.env.MCP_ALLOW_UNAUTHENTICATED;
  });

  it("serves /health without auth", async () => {
    const app = createHttpApp();
    const { baseUrl, server } = await listen(app);
    try {
      const res = await fetch(`${baseUrl}/health`);
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toMatchObject({
        ok: true,
        service: "mcp-beehiiv",
      });
    } finally {
      await closeServer(server);
    }
  });

  it("rejects /mcp without API key", async () => {
    const app = createHttpApp();
    const { baseUrl, server } = await listen(app);
    try {
      const res = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2024-11-05",
            capabilities: {},
            clientInfo: { name: "test", version: "1.0.0" },
          },
        }),
      });
      expect(res.status).toBe(401);
    } finally {
      await closeServer(server);
    }
  });

  it("accepts /mcp with matching X-API-Key", async () => {
    const app = createHttpApp();
    const { baseUrl, server } = await listen(app);
    try {
      const res = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": "test-mcp-key",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2024-11-05",
            capabilities: {},
            clientInfo: { name: "test", version: "1.0.0" },
          },
        }),
      });
      expect(res.status).not.toBe(401);
    } finally {
      await closeServer(server);
    }
  });
});
