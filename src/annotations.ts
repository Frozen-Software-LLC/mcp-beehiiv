import type { HttpMethod } from "./generatedTools.js";

export type ToolAnnotations = {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
};

/** MCP tool annotations derived from HTTP method. */
export function annotationsForMethod(
  method: HttpMethod | string,
): ToolAnnotations {
  const m = method.toUpperCase();
  if (m === "GET") {
    return {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    };
  }
  if (m === "DELETE") {
    return {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: true,
    };
  }
  // POST / PUT / PATCH — writes; not necessarily destructive
  return {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: m === "PUT",
    openWorldHint: true,
  };
}
