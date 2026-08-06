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

# Optional: load Beehiiv secrets from Doppler when DOPPLER_PROJECT / DOPPLER_CONFIG are set.
if [[ -n "${DOPPLER_PROJECT:-}" && -n "${DOPPLER_CONFIG:-}" ]]; then
  if ! command -v doppler >/dev/null 2>&1; then
    echo "DOPPLER_PROJECT is set but doppler CLI is missing." >&2
    exit 1
  fi
  BEEHIIV_API_KEY="$(
    doppler secrets get BEEHIIV_API_KEY \
      --project "$DOPPLER_PROJECT" \
      --config "$DOPPLER_CONFIG" \
      --plain
  )"
  if [[ -z "${BEEHIIV_PUBLICATION_ID:-}" ]]; then
    BEEHIIV_PUBLICATION_ID="$(
      doppler secrets get BEEHIIV_PUBLICATION_ID \
        --project "$DOPPLER_PROJECT" \
        --config "$DOPPLER_CONFIG" \
        --plain 2>/dev/null || true
    )"
  fi
  export BEEHIIV_API_KEY
  export BEEHIIV_PUBLICATION_ID
fi

: "${BEEHIIV_API_KEY:?Set BEEHIIV_API_KEY (or use DOPPLER_PROJECT/DOPPLER_CONFIG)}"

VARS=(
  "BEEHIIV_API_KEY=${BEEHIIV_API_KEY}"
  "MCP_API_KEY=${MCP_API_KEY}"
)
if [[ -n "${BEEHIIV_PUBLICATION_ID:-}" ]]; then
  VARS+=("BEEHIIV_PUBLICATION_ID=${BEEHIIV_PUBLICATION_ID}")
fi

railway variables set "${VARS[@]}"

echo "Deploying mcp-beehiiv to Railway..."
railway up --detach

DOMAIN="$(railway domain 2>/dev/null || true)"
echo
echo "Deployed. MCP endpoint: https://${DOMAIN:-<run railway domain>}/mcp"
echo "MCP auth: X-API-Key: $MCP_API_KEY"
echo "          Authorization: Bearer $MCP_API_KEY"
