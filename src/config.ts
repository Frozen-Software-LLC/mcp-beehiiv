import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

function truthy(raw: string | undefined): boolean {
  const v = raw?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

/** Restrict MCP surface to GET tools (and GET-only beehiiv_request). */
export function isReadOnlyMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return truthy(env.BEEHIIV_READ_ONLY);
}

/**
 * Optional comma-separated tool name prefixes, e.g. "posts,subscriptions,segments".
 * Empty / unset → no prefix filter.
 */
export function toolNamePrefixes(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const raw = env.BEEHIIV_TOOL_FILTER?.trim();
  if (!raw) return [];
  return raw
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
}

export function toolMatchesFilter(
  toolName: string,
  prefixes: string[],
): boolean {
  if (prefixes.length === 0) return true;
  const lower = toolName.toLowerCase();
  return prefixes.some(
    (prefix) => lower === prefix || lower.startsWith(`${prefix}_`),
  );
}

/**
 * Raw beehiiv_request bypasses generated-tool filters.
 * Keep it by default; when BEEHIIV_TOOL_FILTER is set, require BEEHIIV_ALLOW_RAW=true.
 */
export function allowRawRequestTool(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (toolNamePrefixes(env).length === 0) return true;
  return truthy(env.BEEHIIV_ALLOW_RAW);
}

export function packageVersion(): string {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const pkgPath = join(here, "..", "package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
      version?: string;
    };
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}
