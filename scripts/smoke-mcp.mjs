#!/usr/bin/env node
/**
 * Smoke-test the MCP server over stdio: initialize, list tools, call publications_index.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.join(__dirname, '..', 'dist', 'index.js');

function send(proc, msg) {
  proc.stdin.write(JSON.stringify(msg) + '\n');
}

async function readResponse(proc, id) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('timeout waiting for response')), 15000);
    let buffer = '';
    const onData = (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line);
          if (parsed.id === id) {
            clearTimeout(timeout);
            proc.stdout.off('data', onData);
            resolve(parsed);
            return;
          }
        } catch {
          // ignore non-json lines
        }
      }
    };
    proc.stdout.on('data', onData);
  });
}

async function main() {
  const apiKey = process.env.BEEHIIV_API_KEY;
  if (!apiKey) {
    console.error('BEEHIIV_API_KEY required');
    process.exit(1);
  }

  const proc = spawn('node', [serverPath], {
    env: {
      ...process.env,
      BEEHIIV_API_KEY: apiKey,
      BEEHIIV_PUBLICATION_ID: process.env.BEEHIIV_PUBLICATION_ID ?? '',
    },
    stdio: ['pipe', 'pipe', 'inherit'],
  });

  send(proc, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'smoke-test', version: '1.0.0' },
    },
  });

  const init = await readResponse(proc, 1);
  if (init.error) throw new Error(JSON.stringify(init.error));

  send(proc, { jsonrpc: '2.0', method: 'notifications/initialized' });

  send(proc, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
  const tools = await readResponse(proc, 2);
  const toolCount = tools.result?.tools?.length ?? 0;
  console.log(`tools/list: ${toolCount} tools`);

  send(proc, {
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'publications_index', arguments: { limit: 1 } },
  });
  const call = await readResponse(proc, 3);
  const text = call.result?.content?.[0]?.text ?? '';
  const parsed = JSON.parse(text);
  console.log('publications_index:', parsed.ok ? 'OK' : 'FAIL', parsed.status);

  proc.kill();
  if (!parsed.ok) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
