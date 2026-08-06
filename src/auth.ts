import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export function extractApiKey(req: Request): string {
	const headerKey = req.headers["x-api-key"];
	if (typeof headerKey === "string" && headerKey.trim()) {
		return headerKey.trim();
	}

	const auth = req.headers.authorization?.trim() ?? "";
	if (!auth) return "";

	const parts = auth.split(/\s+/, 2);
	if (parts.length === 2 && parts[0].toLowerCase() === "bearer") {
		return parts[1].trim();
	}

	return auth;
}

function writeApiKeyChallenge(res: Response, errorCode: string): void {
	const challenge = errorCode
		? `Bearer realm="mcp-beehiiv", error="${errorCode}"`
		: 'Bearer realm="mcp-beehiiv"';
	res.setHeader("WWW-Authenticate", challenge);
}

function keysEqual(provided: string, expected: string): boolean {
	const a = Buffer.from(provided);
	const b = Buffer.from(expected);
	if (a.length !== b.length) return false;
	return timingSafeEqual(a, b);
}

/** True when HTTP MCP may run without MCP_API_KEY (local/dev only). */
export function allowUnauthenticatedMcp(
	env: NodeJS.ProcessEnv = process.env,
): boolean {
	const raw = env.MCP_ALLOW_UNAUTHENTICATED?.trim().toLowerCase();
	return raw === "1" || raw === "true" || raw === "yes";
}

/**
 * Fail closed for hosted MCP: require MCP_API_KEY unless explicitly opted out.
 * Call at HTTP server startup before listening.
 */
export function assertMcpApiKeyConfigured(
	env: NodeJS.ProcessEnv = process.env,
): void {
	if (env.MCP_API_KEY?.trim()) return;
	if (allowUnauthenticatedMcp(env)) return;
	throw new Error(
		"MCP_API_KEY is required for the HTTP MCP server. Set MCP_API_KEY, or set MCP_ALLOW_UNAUTHENTICATED=true for local development only.",
	);
}

export function requireMcpApiKey(
	req: Request,
	res: Response,
	next: NextFunction,
): void {
	const expected = process.env.MCP_API_KEY?.trim();
	if (!expected) {
		if (allowUnauthenticatedMcp()) {
			next();
			return;
		}
		writeApiKeyChallenge(res, "invalid_token");
		res.status(401).json({
			error: "MCP_API_KEY is not configured on the server",
		});
		return;
	}

	const provided = extractApiKey(req);
	if (provided && keysEqual(provided, expected)) {
		next();
		return;
	}

	writeApiKeyChallenge(res, "invalid_token");
	res
		.status(401)
		.json({ error: provided ? "Invalid API key" : "Missing API key" });
}
