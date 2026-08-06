# mcp-beehiiv

MCP server wrapping the [Beehiiv API v2](https://developers.beehiiv.com/) with **full read/write access by default** (create/schedule posts, subscribers, segments, webhooks, etc.). Uses your API key directly — every documented REST endpoint is available.

> Default is **write-enabled**. Set `BEEHIIV_READ_ONLY=true` only if you want GET tools exclusively.

## Features

- Auto-generated tools from Beehiiv OpenAPI (posts, subscriptions, segments, automations, webhooks, …)
- `beehiiv_request` escape hatch for raw API calls
- Default `BEEHIIV_PUBLICATION_ID` (`publicationId` optional on tools)
- Response trimming + default list `limit` so agents can plan posting schedules without flooding context
- DELETE confirmation (`confirm: true`) — creates/updates stay free
- MCP tool annotations (`readOnlyHint` / `destructiveHint`)
- Argument validation against generated JSON Schema
- Optional read-only mode + tool prefix filters
- Retries on Beehiiv `429` / transient `5xx`
- Stdio + hosted HTTP (`/mcp`) with request logging

## Setup

```bash
npm install
npm run build
```

### Environment

| Variable                         | Required   | Default | Description                                          |
| -------------------------------- | ---------- | ------- | ---------------------------------------------------- |
| `BEEHIIV_API_KEY`                | Yes        | —       | Beehiiv API key (Bearer)                             |
| `BEEHIIV_PUBLICATION_ID`         | No         | —       | Default `publicationId` for path params              |
| `BEEHIIV_READ_ONLY`              | No         | off     | `true` → GET tools only                              |
| `BEEHIIV_TOOL_FILTER`            | No         | —       | Comma prefixes, e.g. `posts,subscriptions`           |
| `BEEHIIV_ALLOW_RAW`              | No         | —       | Keep `beehiiv_request` when a tool filter is set     |
| `BEEHIIV_REQUIRE_DELETE_CONFIRM` | No         | **on**  | DELETE needs `confirm:true` (`false` to disable)     |
| `BEEHIIV_MAX_RESPONSE_CHARS`     | No         | `48000` | Cap tool result size (`0` = unlimited)               |
| `BEEHIIV_DEFAULT_LIST_LIMIT`     | No         | `10`    | Inject `limit` on list GETs when omitted (`0` = off) |
| `MCP_API_KEY`                    | Yes (HTTP) | —       | Client key for hosted `/mcp`                         |
| `MCP_ALLOW_UNAUTHENTICATED`      | No         | off     | Local HTTP only                                      |

## Cursor / Claude Desktop

See [`examples/`](./examples/) for copy-paste configs.

**Full read/write** (recommended for posting schedules):

```json
{
  "mcpServers": {
    "beehiiv": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-beehiiv/dist/index.js"],
      "env": {
        "BEEHIIV_API_KEY": "your-api-key",
        "BEEHIIV_PUBLICATION_ID": "pub_your-publication-id"
      }
    }
  }
}
```

After publishing to npm you can use `npx -y @frozen-software/mcp-beehiiv`. Until then, build from source.

## Tool naming

- `posts_index` — list posts (default `limit=10` if omitted)
- `posts_create` — create/schedule a post
- `subscriptions_create` — add subscriber
- DELETE tools require `"confirm": true`

## OpenAPI refresh

Vendored spec: `openapi/api-reference.json`.

```bash
# Fail CI if generated tools drift from the vendored spec
npm run openapi:check

# Replace spec from a local OpenAPI JSON export, then regenerate
npm run openapi:refresh -- --from ./path/to/openapi.json

# Or from a URL that returns OpenAPI JSON
BEEHIIV_OPENAPI_URL=https://example.com/openapi.json npm run openapi:refresh
```

## Railway (hosted MCP)

HTTP Streamable MCP at `/mcp`. Requires `MCP_API_KEY` (unless `MCP_ALLOW_UNAUTHENTICATED=true`). Requests log `requestId`, path, status, duration — never API keys or bodies.

```bash
export BEEHIIV_API_KEY=...
export BEEHIIV_PUBLICATION_ID=pub_...   # optional
export MCP_API_KEY="$(openssl rand -hex 32)"
./scripts/deploy-railway.sh
```

## Development

```bash
npm run generate
npm run openapi:check
npm run typecheck
npm test
npm run build
npm run dev
MCP_ALLOW_UNAUTHENTICATED=true npm run dev:http
```

## License

MIT
