import { describe, expect, it } from "vitest";
import { annotationsForMethod } from "../src/annotations.js";
import {
  defaultListLimit,
  maxResponseChars,
  requireDeleteConfirm,
} from "../src/config.js";
import { formatBoundedToolResult } from "../src/response.js";
import { clearValidationCache, validateToolArgs } from "../src/validate.js";

describe("annotationsForMethod", () => {
  it("marks GET as read-only", () => {
    expect(annotationsForMethod("GET")).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
  });

  it("marks DELETE as destructive", () => {
    expect(annotationsForMethod("DELETE")).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
    });
  });

  it("marks POST as write but not destructive", () => {
    expect(annotationsForMethod("POST")).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
    });
  });
});

describe("formatBoundedToolResult", () => {
  it("passes through small payloads", () => {
    const result = formatBoundedToolResult(
      { status: 200, ok: true, data: { data: [{ id: "1" }] } },
      48_000,
    );
    expect(result.isError).toBe(false);
    expect(JSON.parse(result.content[0].text)).toMatchObject({ ok: true });
  });

  it("truncates huge list payloads within budget", () => {
    const huge = {
      data: Array.from({ length: 200 }, (_, i) => ({
        id: `post_${i}`,
        title: `Title ${i}`,
        content: "x".repeat(500),
      })),
    };
    const maxChars = 2_000;
    const result = formatBoundedToolResult(
      { status: 200, ok: true, data: huge },
      maxChars,
    );
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.truncated).toBe(true);
    expect(parsed.originalChars).toBeGreaterThan(maxChars);
    expect(result.content[0].text.length).toBeLessThanOrEqual(maxChars);
  });

  it("disables bounding when maxChars is 0", () => {
    const result = formatBoundedToolResult(
      { status: 200, ok: true, data: { ok: true } },
      0,
    );
    expect(JSON.parse(result.content[0].text).truncated).toBeUndefined();
  });
});

describe("validateToolArgs", () => {
  it("rejects missing required fields", () => {
    clearValidationCache();
    const result = validateToolArgs(
      "demo",
      {
        type: "object",
        properties: { email: { type: "string" } },
        required: ["email"],
      },
      {},
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/email/i);
  });

  it("accepts valid payloads", () => {
    clearValidationCache();
    const result = validateToolArgs(
      "demo_ok",
      {
        type: "object",
        properties: { email: { type: "string" } },
        required: ["email"],
      },
      { email: "a@b.com" },
    );
    expect(result).toEqual({ ok: true });
  });

  it("does not reuse validators across different required sets for the same tool name", () => {
    clearValidationCache();
    const withConfirm = {
      type: "object",
      properties: { confirm: { type: "boolean" }, id: { type: "string" } },
      required: ["confirm", "id"],
    };
    const withoutConfirm = {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    };

    expect(
      validateToolArgs("same_tool", withConfirm, { id: "x", confirm: true }),
    ).toEqual({ ok: true });
    // Must still accept without confirm when schema no longer requires it
    expect(validateToolArgs("same_tool", withoutConfirm, { id: "x" })).toEqual({
      ok: true,
    });
    // And still reject missing confirm against the confirm schema
    const missing = validateToolArgs("same_tool", withConfirm, { id: "x" });
    expect(missing.ok).toBe(false);
  });
});

describe("config defaults", () => {
  it("requires delete confirm by default", () => {
    expect(requireDeleteConfirm({})).toBe(true);
    expect(
      requireDeleteConfirm({ BEEHIIV_REQUIRE_DELETE_CONFIRM: "false" }),
    ).toBe(false);
  });

  it("has sensible response and list defaults", () => {
    expect(maxResponseChars({})).toBe(48_000);
    expect(defaultListLimit({})).toBe(10);
    expect(defaultListLimit({ BEEHIIV_DEFAULT_LIST_LIMIT: "0" })).toBe(0);
  });
});
