#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if ! command -v railway >/dev/null 2>&1; then
  echo "Install Railway CLI: npm install -g @railway/cli" >&2
  exit 1
fi

if ! railway whoami >/dev/null 2>&1; then
  echo "Railway CLI is not authenticated." >&2
  echo "Set RAILWAY_TOKEN or RAILWAY_API_TOKEN, or run: railway login" >&2
  exit 1
fi

if [[ ! -f .railway/config.json ]]; then
  railway init --name mcp-beehiiv
fi

MCP_API_KEY="${MCP_API_KEY:-$(openssl rand -hex 32)}"

doppler run --project dealseek --config prd -- bash -c "
  railway variables set \
    BEEHIIV_API_KEY=\"\$BEEHIIV_API_KEY\" \
    BEEHIIV_PUBLICATION_ID=\"pub_477b0b68-0ab1-4b3f-954e-d1f6302b58a7\" \
    MCP_API_KEY=\"$MCP_API_KEY\"
"

echo "Deploying mcp-beehiiv to Railway..."
railway up --detach

DOMAIN="$(railway domain 2>/dev/null || true)"
echo
echo "Deployed. MCP endpoint: https://${DOMAIN:-<run railway domain>}/mcp"
echo "MCP auth: X-API-Key: $MCP_API_KEY"
echo "          Authorization: Bearer $MCP_API_KEY"
