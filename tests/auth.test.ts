import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { extractApiKey, requireMcpApiKey } from '../src/auth.js';

function mockReq(headers: Record<string, string>): Request {
  return { headers } as Request;
}

describe('extractApiKey', () => {
  it('prefers X-API-Key', () => {
    expect(
      extractApiKey(
        mockReq({
          'x-api-key': 'key-from-header',
          authorization: 'Bearer other',
        })
      )
    ).toBe('key-from-header');
  });

  it('accepts Authorization Bearer', () => {
    expect(extractApiKey(mockReq({ authorization: 'Bearer tmk_test' }))).toBe('tmk_test');
  });

  it('accepts bare Authorization value', () => {
    expect(extractApiKey(mockReq({ authorization: 'bare-key' }))).toBe('bare-key');
  });
});

describe('requireMcpApiKey', () => {
  it('rejects missing key when MCP_API_KEY is set', () => {
    process.env.MCP_API_KEY = 'expected-key';
    const next = vi.fn();
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
      setHeader: vi.fn(),
    } as unknown as Response;

    requireMcpApiKey(mockReq({}), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    delete process.env.MCP_API_KEY;
  });

  it('accepts matching X-API-Key', () => {
    process.env.MCP_API_KEY = 'expected-key';
    const next = vi.fn();
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
      setHeader: vi.fn(),
    } as unknown as Response;

    requireMcpApiKey(mockReq({ 'x-api-key': 'expected-key' }), res, next);

    expect(next).toHaveBeenCalledOnce();
    delete process.env.MCP_API_KEY;
  });
});
