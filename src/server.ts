import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import type { BeehiivClient } from "./client.js";
import {
  allowRawRequestTool,
  isReadOnlyMode,
  packageVersion,
  toolMatchesFilter,
  toolNamePrefixes,
} from "./config.js";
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

function sanitizeQuery(
  query: Record<string, unknown>,
): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(query)) {
    if (key === "Authorization" || key === "authorization") continue;
    cleaned[key] = value;
  }
  return cleaned;
}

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

function formatError(message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true,
  };
}

export function selectTools(
  tools: BeehiivToolDefinition[] = BEEHIIV_TOOLS,
  env: NodeJS.ProcessEnv = process.env,
): BeehiivToolDefinition[] {
  const readOnly = isReadOnlyMode(env);
  const prefixes = toolNamePrefixes(env);
  return tools.filter((tool) => {
    if (readOnly && tool.method !== "GET") return false;
    return toolMatchesFilter(tool.name, prefixes);
  });
}

export function createBeehiivMcpServer(
  client: BeehiivClient,
  env: NodeJS.ProcessEnv = process.env,
): Server {
  const server = new Server(
    {
      name: "beehiiv",
      version: packageVersion(),
    },
    { capabilities: { tools: {} } },
  );

  const activeTools = selectTools(BEEHIIV_TOOLS, env);
  const toolMap = new Map(activeTools.map((tool) => [tool.name, tool]));
  const readOnly = isReadOnlyMode(env);
  const includeRaw = allowRawRequestTool(env);

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const tools = [
      ...activeTools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      })),
    ];
    if (includeRaw) {
      tools.push({
        ...RAW_REQUEST_TOOL,
        description: readOnly
          ? `${RAW_REQUEST_TOOL.description} Read-only mode: only GET is allowed.`
          : RAW_REQUEST_TOOL.description,
      });
    }
    return { tools };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const args = (request.params.arguments ?? {}) as Record<string, unknown>;

    if (request.params.name === "beehiiv_request") {
      if (!includeRaw) {
        return formatError(
          "beehiiv_request is disabled while BEEHIIV_TOOL_FILTER is set. Set BEEHIIV_ALLOW_RAW=true to re-enable the escape hatch.",
        );
      }
      const method = String(args.method ?? "GET").toUpperCase();
      if (readOnly && method !== "GET") {
        return formatError(
          `Read-only mode is enabled (BEEHIIV_READ_ONLY). Refusing ${method} via beehiiv_request.`,
        );
      }
      const pathTemplate = String(args.path ?? "");
      const pathParams = (args.path_params ?? {}) as Record<string, unknown>;
      const query = sanitizeQuery(
        (args.query ?? {}) as Record<string, unknown>,
      );
      const response = await client.request({
        method,
        path: client.resolvePath(pathTemplate, pathParams),
        query,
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
