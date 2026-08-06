import type { Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	assertMcpApiKeyConfigured,
	extractApiKey,
	requireMcpApiKey,
} from "../src/auth.js";

function mockReq(headers: Record<string, string>): Request {
	return { headers } as Request;
}

afterEach(() => {
	delete process.env.MCP_API_KEY;
	delete process.env.MCP_ALLOW_UNAUTHENTICATED;
});

describe("extractApiKey", () => {
	it("prefers X-API-Key", () => {
		expect(
			extractApiKey(
				mockReq({
					"x-api-key": "key-from-header",
					authorization: "Bearer other",
				}),
			),
		).toBe("key-from-header");
	});

	it("accepts Authorization Bearer", () => {
		expect(extractApiKey(mockReq({ authorization: "Bearer tmk_test" }))).toBe(
			"tmk_test",
		);
	});

	it("accepts bare Authorization value", () => {
		expect(extractApiKey(mockReq({ authorization: "bare-key" }))).toBe(
			"bare-key",
		);
	});
});

describe("assertMcpApiKeyConfigured", () => {
	it("throws when MCP_API_KEY is missing", () => {
		expect(() => assertMcpApiKeyConfigured({})).toThrow(
			/MCP_API_KEY is required/,
		);
	});

	it("allows missing key when MCP_ALLOW_UNAUTHENTICATED is set", () => {
		expect(() =>
			assertMcpApiKeyConfigured({ MCP_ALLOW_UNAUTHENTICATED: "true" }),
		).not.toThrow();
	});

	it("passes when MCP_API_KEY is set", () => {
		expect(() =>
			assertMcpApiKeyConfigured({ MCP_API_KEY: "secret" }),
		).not.toThrow();
	});
});

describe("requireMcpApiKey", () => {
	it("rejects when MCP_API_KEY is unset (fail closed)", () => {
		const next = vi.fn();
		const res = {
			status: vi.fn().mockReturnThis(),
			json: vi.fn(),
			setHeader: vi.fn(),
		} as unknown as Response;

		requireMcpApiKey(mockReq({}), res, next);

		expect(next).not.toHaveBeenCalled();
		expect(res.status).toHaveBeenCalledWith(401);
	});

	it("allows unauthenticated only when opted in", () => {
		process.env.MCP_ALLOW_UNAUTHENTICATED = "1";
		const next = vi.fn();
		const res = {
			status: vi.fn().mockReturnThis(),
			json: vi.fn(),
			setHeader: vi.fn(),
		} as unknown as Response;

		requireMcpApiKey(mockReq({}), res, next);

		expect(next).toHaveBeenCalledOnce();
	});

	it("rejects missing key when MCP_API_KEY is set", () => {
		process.env.MCP_API_KEY = "expected-key";
		const next = vi.fn();
		const res = {
			status: vi.fn().mockReturnThis(),
			json: vi.fn(),
			setHeader: vi.fn(),
		} as unknown as Response;

		requireMcpApiKey(mockReq({}), res, next);

		expect(next).not.toHaveBeenCalled();
		expect(res.status).toHaveBeenCalledWith(401);
	});

	it("accepts matching X-API-Key", () => {
		process.env.MCP_API_KEY = "expected-key";
		const next = vi.fn();
		const res = {
			status: vi.fn().mockReturnThis(),
			json: vi.fn(),
			setHeader: vi.fn(),
		} as unknown as Response;

		requireMcpApiKey(mockReq({ "x-api-key": "expected-key" }), res, next);

		expect(next).toHaveBeenCalledOnce();
	});
});
