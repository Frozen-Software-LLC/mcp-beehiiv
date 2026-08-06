import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { annotationsForMethod } from "./annotations.js";
import type { BeehiivClient } from "./client.js";
import {
  allowRawRequestTool,
  defaultListLimit,
  isReadOnlyMode,
  maxResponseChars,
  packageVersion,
  requireDeleteConfirm,
  toolMatchesFilter,
  toolNamePrefixes,
} from "./config.js";
import { BEEHIIV_TOOLS, type BeehiivToolDefinition } from "./generatedTools.js";
import { formatBoundedToolResult } from "./response.js";
import { validateToolArgs } from "./validate.js";

const RAW_REQUEST_TOOL = {
  name: "beehiiv_request",
  description:
    "Raw Beehiiv API v2 request. Prefer generated tools when possible. Path must start with / (e.g. /publications/{publicationId}/posts). DELETE requires confirm:true when delete confirmation is enabled.",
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
      confirm: {
        type: "boolean",
        description:
          "Required true when method is DELETE and delete confirmation is enabled.",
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
    if (key === "confirm") continue;
    cleaned[key] = value;
  }
  return cleaned;
}

function isConfirmTrue(value: unknown): boolean {
  return value === true || value === "true" || value === 1 || value === "1";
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
    if (
      key === "Authorization" ||
      key === "authorization" ||
      key === "confirm"
    ) {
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

function formatError(message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true,
  };
}

function applyDefaultListLimit(
  tool: BeehiivToolDefinition,
  query: Record<string, unknown>,
  env: NodeJS.ProcessEnv,
): Record<string, unknown> {
  if (tool.method !== "GET") return query;
  const props = (tool.inputSchema.properties ?? {}) as Record<string, unknown>;
  if (!props.limit) return query;
  if (query.limit !== undefined && query.limit !== null && query.limit !== "") {
    return query;
  }
  const limit = defaultListLimit(env);
  if (limit <= 0) return query;
  return { ...query, limit };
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
  const deleteConfirm = requireDeleteConfirm(env);
  const responseBudget = maxResponseChars(env);

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const tools = activeTools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: annotationsForMethod(tool.method),
    }));

    if (includeRaw) {
      tools.push({
        name: RAW_REQUEST_TOOL.name,
        description: readOnly
          ? `${RAW_REQUEST_TOOL.description} Read-only mode: only GET is allowed.`
          : RAW_REQUEST_TOOL.description,
        inputSchema: RAW_REQUEST_TOOL.inputSchema as unknown as Record<
          string,
          unknown
        >,
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          openWorldHint: true,
        },
      });
    }
    return { tools };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const args = {
      ...((request.params.arguments ?? {}) as Record<string, unknown>),
    };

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
      if (
        method === "DELETE" &&
        deleteConfirm &&
        !isConfirmTrue(args.confirm)
      ) {
        return formatError(
          "Destructive DELETE via beehiiv_request requires confirm:true (or set BEEHIIV_REQUIRE_DELETE_CONFIRM=false).",
        );
      }
      const pathTemplate = String(args.path ?? "");
      if (!pathTemplate.startsWith("/")) {
        return formatError(
          "beehiiv_request path must start with / (e.g. /publications/{publicationId}/posts).",
        );
      }
      const pathParams = (args.path_params ?? {}) as Record<string, unknown>;
      const query = sanitizeQuery(
        (args.query ?? {}) as Record<string, unknown>,
      );
      try {
        const response = await client.request({
          method,
          path: client.resolvePath(pathTemplate, pathParams),
          query,
          body: args.body,
        });
        return formatBoundedToolResult(response, responseBudget);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Beehiiv request failed";
        return formatError(message);
      }
    }

    const tool = toolMap.get(request.params.name);
    if (!tool) {
      throw new Error(`Unknown tool: ${request.params.name}`);
    }

    if (
      tool.method === "DELETE" &&
      deleteConfirm &&
      !isConfirmTrue(args.confirm)
    ) {
      return formatError(
        `Destructive tool ${tool.name} requires confirm:true (or set BEEHIIV_REQUIRE_DELETE_CONFIRM=false).`,
      );
    }

    // Soften validation when publicationId omitted but env default exists.
    const schema = structuredClone(tool.inputSchema) as Record<string, unknown>;
    if (client.publicationId) {
      const required = Array.isArray(schema.required)
        ? (schema.required as string[]).filter((key) => key !== "publicationId")
        : undefined;
      if (required) {
        if (required.length) schema.required = required;
        else delete schema.required;
      }
    }
    // confirm is enforced above; when deleteConfirm is off, drop from schema required.
    if (tool.method === "DELETE" && !deleteConfirm) {
      const props = (schema.properties ?? {}) as Record<string, unknown>;
      delete props.confirm;
      if (Array.isArray(schema.required)) {
        schema.required = (schema.required as string[]).filter(
          (key) => key !== "confirm",
        );
        if ((schema.required as string[]).length === 0) delete schema.required;
      }
    } else if (tool.method === "DELETE" && "confirm" in args) {
      // Ajv expects boolean; agents often send "true".
      args.confirm = isConfirmTrue(args.confirm);
    }

    const validation = validateToolArgs(tool.name, schema, args);
    if (!validation.ok) {
      return formatError(validation.message);
    }

    try {
      const split = splitToolArgs(tool, args, client);
      const query = applyDefaultListLimit(tool, split.query, env);
      const response = await client.request({
        method: tool.method,
        path: split.path,
        query,
        body: split.body,
      });
      return formatBoundedToolResult(response, responseBudget);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Beehiiv request failed";
      return formatError(message);
    }
  });

  return server;
}
