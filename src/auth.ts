import type { NextFunction, Request, Response } from 'express';

export function extractApiKey(req: Request): string {
  const headerKey = req.headers['x-api-key'];
  if (typeof headerKey === 'string' && headerKey.trim()) {
    return headerKey.trim();
  }

  const auth = req.headers.authorization?.trim() ?? '';
  if (!auth) return '';

  const parts = auth.split(/\s+/, 2);
  if (parts.length === 2 && parts[0].toLowerCase() === 'bearer') {
    return parts[1].trim();
  }

  return auth;
}

function writeApiKeyChallenge(res: Response, errorCode: string): void {
  const challenge = errorCode
    ? `Bearer realm="mcp-beehiiv", error="${errorCode}"`
    : 'Bearer realm="mcp-beehiiv"';
  res.setHeader('WWW-Authenticate', challenge);
}

export function requireMcpApiKey(req: Request, res: Response, next: NextFunction): void {
  const expected = process.env.MCP_API_KEY?.trim();
  if (!expected) {
    next();
    return;
  }

  const provided = extractApiKey(req);
  if (provided && provided === expected) {
    next();
    return;
  }

  writeApiKeyChallenge(res, provided ? 'invalid_token' : 'invalid_token');
  res.status(401).json({ error: provided ? 'Invalid API key' : 'Missing API key' });
}
