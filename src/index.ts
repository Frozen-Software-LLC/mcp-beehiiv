#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createBeehiivClientFromEnv } from './client.js';
import { createBeehiivMcpServer } from './server.js';

async function main(): Promise<void> {
  const client = createBeehiivClientFromEnv();
  const server = createBeehiivMcpServer(client);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error('[mcp-beehiiv] fatal:', error);
  process.exit(1);
});
