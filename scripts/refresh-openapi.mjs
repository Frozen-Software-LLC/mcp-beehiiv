#!/usr/bin/env node
/**
 * Refresh openapi/api-reference.json from a URL or local file, then regenerate tools.
 *
 * Usage:
 *   BEEHIIV_OPENAPI_URL=https://example.com/openapi.json npm run openapi:refresh
 *   npm run openapi:refresh -- --from ./path/to/spec.json
 *   npm run openapi:check   # regenerate from vendored spec; fail if generatedTools drifts
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const specPath = path.join(root, 'openapi', 'api-reference.json');
const generatedPath = path.join(root, 'src', 'generatedTools.ts');

function parseArgs(argv) {
  const out = { check: false, from: undefined };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check') out.check = true;
    else if (arg === '--from') out.from = argv[++i];
  }
  return out;
}

function assertOpenApi(spec) {
  if (!spec || typeof spec !== 'object') {
    throw new Error('OpenAPI document must be a JSON object');
  }
  if (!spec.openapi && !spec.swagger) {
    throw new Error('Missing openapi/swagger version field');
  }
  if (!spec.paths || typeof spec.paths !== 'object') {
    throw new Error('OpenAPI document missing paths');
  }
  const pathCount = Object.keys(spec.paths).length;
  if (pathCount < 1) {
    throw new Error('OpenAPI document has no paths');
  }
  return pathCount;
}

async function loadSpec(from, url) {
  if (from) {
    const abs = path.resolve(from);
    const raw = fs.readFileSync(abs, 'utf8');
    return JSON.parse(raw);
  }
  if (!url) {
    throw new Error(
      'Set BEEHIIV_OPENAPI_URL or pass --from <file.json> to refresh the OpenAPI spec.'
    );
  }
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch OpenAPI (${response.status}) from ${url}`);
  }
  const contentType = response.headers.get('content-type') ?? '';
  const text = await response.text();
  if (contentType.includes('html') || text.trimStart().startsWith('<!')) {
    throw new Error(
      `URL returned HTML, not OpenAPI JSON: ${url}. Export the Beehiiv OpenAPI JSON and use --from or a direct JSON URL.`
    );
  }
  return JSON.parse(text);
}

function regenerate() {
  execFileSync(process.execPath, [path.join(root, 'scripts', 'generate-tools.mjs')], {
    cwd: root,
    stdio: 'inherit',
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.check) {
    const before = fs.readFileSync(generatedPath, 'utf8');
    regenerate();
    const after = fs.readFileSync(generatedPath, 'utf8');
    if (before !== after) {
      console.error(
        'src/generatedTools.ts is out of date. Run `npm run generate` and commit the result.'
      );
      process.exit(1);
    }
    console.log('OpenAPI codegen is up to date.');
    return;
  }

  const url = process.env.BEEHIIV_OPENAPI_URL?.trim();
  const spec = await loadSpec(args.from, url);
  const pathCount = assertOpenApi(spec);
  fs.mkdirSync(path.dirname(specPath), { recursive: true });
  fs.writeFileSync(specPath, `${JSON.stringify(spec, null, 2)}\n`);
  console.log(`Wrote OpenAPI with ${pathCount} paths to ${specPath}`);
  regenerate();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
