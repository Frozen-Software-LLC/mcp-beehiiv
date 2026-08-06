import { assertMcpApiKeyConfigured } from "./auth.js";
import { createHttpApp } from "./httpApp.js";

try {
  assertMcpApiKeyConfigured();
} catch (error) {
  console.error(
    "[mcp-beehiiv]",
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
}

const app = createHttpApp();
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
