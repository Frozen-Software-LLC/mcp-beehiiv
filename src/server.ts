import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import type { BeehiivClient } from "./client.js";
import { BEEHIIV_TOOLS, type BeehiivToolDefinition } from "./generatedTools.js";

const RAW_REQUEST_TOOL = {
  name: "beehiiv_request",
  description:
    "Raw Beehiiv API v2 request. Use generated tools when possible. Path must start with / (e.g. /publications/{publicationId}/posts).",
  inputSchema: {
    type: "object",
    properties: {
      method: {
        type: "string",
        enum: ["GET", "POST", "PUT", "PATCH", "DELETE"],
        description: "HTTP method",
      },
      path: {
        type: "string",
        description:
          "API path under /v2, with {param} placeholders filled from path_params",
      },
      path_params: {
        type: "object",
        additionalProperties: { type: "string" },
        description: "Values for {placeholder} segments in path",
      },
      query: {
        type: "object",
        additionalProperties: true,
        description: "Query string parameters",
      },
      body: {
        type: "object",
        additionalProperties: true,
        description: "JSON request body",
      },
    },
    required: ["method", "path"],
  },
} as const;

/** Exported for tests — splits MCP tool args into path/query/body. */
export function splitToolArgs(
  tool: BeehiivToolDefinition,
  args: Record<string, unknown>,
  client: BeehiivClient,
): { path: string; query: Record<string, unknown>; body?: unknown } {
  const pathParamNames = [...tool.pathTemplate.matchAll(/\{([^}]+)\}/g)].map(
    (m) => m[1],
  );
  const pathArgs: Record<string, unknown> = {};
  const query: Record<string, unknown> = {};
  let body: unknown;

  for (const [key, value] of Object.entries(args)) {
    // Auth is env-based; never forward header leftovers into the query string.
    if (key === "Authorization" || key === "authorization") {
      continue;
    }
    if (key === "body") {
      body = value;
      continue;
    }
    if (pathParamNames.includes(key)) {
      pathArgs[key] = value;
      continue;
    }
    query[key] = value;
  }

  return {
    path: client.resolvePath(tool.pathTemplate, pathArgs),
    query,
    body,
  };
}

function formatToolResult(response: {
  status: number;
  ok: boolean;
  data: unknown;
}) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(response, null, 2),
      },
    ],
    isError: !response.ok,
  };
}

export function createBeehiivMcpServer(client: BeehiivClient): Server {
  const server = new Server(
    {
      name: "beehiiv",
      version: "1.0.0",
    },
    { capabilities: { tools: {} } },
  );

  const toolMap = new Map(BEEHIIV_TOOLS.map((tool) => [tool.name, tool]));

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      ...BEEHIIV_TOOLS.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      })),
      RAW_REQUEST_TOOL,
    ],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const args = (request.params.arguments ?? {}) as Record<string, unknown>;

    if (request.params.name === "beehiiv_request") {
      const method = String(args.method ?? "GET");
      const pathTemplate = String(args.path ?? "");
      const pathParams = (args.path_params ?? {}) as Record<string, unknown>;
      const response = await client.request({
        method,
        path: client.resolvePath(pathTemplate, pathParams),
        query: (args.query ?? {}) as Record<string, unknown>,
        body: args.body,
      });
      return formatToolResult(response);
    }

    const tool = toolMap.get(request.params.name);
    if (!tool) {
      throw new Error(`Unknown tool: ${request.params.name}`);
    }

    const { path, query, body } = splitToolArgs(tool, args, client);
    const response = await client.request({
      method: tool.method,
      path,
      query,
      body,
    });
    return formatToolResult(response);
  });

  return server;
}
