# mcp-beehiiv

MCP server that wraps the [Beehiiv API v2](https://developers.beehiiv.com/) with **full read/write access**. Inspired by Beehiiv MCP v2, but uses your API key directly instead of OAuth — so every documented REST endpoint is available, including writes (posts, segments, subscriptions, webhooks, etc.).

## Features

- **78 auto-generated tools** from Beehiiv's OpenAPI spec (publications, posts, subscriptions, segments, automations, webhooks, tiers, polls, and more)
- **`beehiiv_request`** escape hatch for raw API calls
- Default publication ID via env for DealSeek-style single-publication setups
- Stdio MCP transport — works with Cursor, Claude Desktop, Claude Code, Codex, LobsterMane, etc.

## Setup

```bash
npm install
npm run build
```

### Environment

| Variable | Required | Description |
|----------|----------|-------------|
| `BEEHIIV_API_KEY` | Yes | Beehiiv API key (Bearer token) |
| `BEEHIIV_PUBLICATION_ID` | No | Default `publicationId` for path params (e.g. `pub_…`) |

## Cursor / Claude Code

Add to your MCP config:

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

Or via npx after publishing:

```json
{
  "mcpServers": {
    "beehiiv": {
      "command": "npx",
      "args": ["-y", "@frozen-software/mcp-beehiiv"],
      "env": {
        "BEEHIIV_API_KEY": "your-api-key"
      }
    }
  }
}
```

## Tool naming

Tools follow `{resource}_{operationId}` from the OpenAPI tags, e.g.:

- `publications_index` — list publications
- `posts_index` — list posts
- `posts_create` — create post (Enterprise beta)
- `segments_create` — create segment
- `subscriptions_create` — add subscriber

Run `npm run generate` after updating `openapi/api-reference.json` to refresh tools.

## Railway (hosted MCP)

The HTTP server exposes Streamable MCP at `/mcp` (stateless). Beehiiv credentials stay server-side; clients authenticate with an API key (same pattern as TrackerMane MCP).

```bash
npm install -g @railway/cli
export RAILWAY_TOKEN=...   # account or project token
./scripts/deploy-railway.sh
```

Manual:

```bash
railway init --name mcp-beehiiv
doppler run --project dealseek --config prd -- railway variables set \
  BEEHIIV_API_KEY="$BEEHIIV_API_KEY" \
  BEEHIIV_PUBLICATION_ID=pub_477b0b68-0ab1-4b3f-954e-d1f6302b58a7 \
  MCP_API_KEY="$(openssl rand -hex 32)"
railway up --detach
railway domain
```

Send the key on every request via `X-API-Key: <key>` (preferred for LobsterMane) or `Authorization: Bearer <key>`.

LobsterMane custom MCP (HTTP):

```json
{
  "kind": "http",
  "url": "https://<your-service>.up.railway.app/mcp",
  "headers": { "X-API-Key": "${BEEHIIV_MCP_API_KEY}" }
}
```

## Development

```bash
npm run generate   # regenerate tools from OpenAPI
npm run typecheck
npm test
npm run dev        # stdio server via tsx
```

## License

MIT
