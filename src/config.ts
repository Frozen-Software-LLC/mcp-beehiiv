import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

function truthy(raw: string | undefined): boolean {
	const v = raw?.trim().toLowerCase();
	return v === "1" || v === "true" || v === "yes";
}

function falsy(raw: string | undefined): boolean {
	const v = raw?.trim().toLowerCase();
	return v === "0" || v === "false" || v === "no";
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

/** DELETE tools require confirm:true unless explicitly disabled. Default: on. */
export function requireDeleteConfirm(
	env: NodeJS.ProcessEnv = process.env,
): boolean {
	if (falsy(env.BEEHIIV_REQUIRE_DELETE_CONFIRM)) return false;
	if (truthy(env.BEEHIIV_REQUIRE_DELETE_CONFIRM)) return true;
	return true;
}

/** Max JSON characters returned to the model. Default 48_000. Set 0 to disable. */
export function maxResponseChars(env: NodeJS.ProcessEnv = process.env): number {
	const raw = env.BEEHIIV_MAX_RESPONSE_CHARS?.trim();
	if (raw === undefined || raw === "") return 48_000;
	const n = Number(raw);
	if (!Number.isFinite(n) || n < 0) return 48_000;
	return Math.floor(n);
}

/**
 * Default `limit` query for list GETs when the tool schema has `limit` and caller omitted it.
 * Default 10. Set 0 to disable.
 */
export function defaultListLimit(env: NodeJS.ProcessEnv = process.env): number {
	const raw = env.BEEHIIV_DEFAULT_LIST_LIMIT?.trim();
	if (raw === undefined || raw === "") return 10;
	const n = Number(raw);
	if (!Number.isFinite(n) || n < 0) return 10;
	return Math.floor(n);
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
