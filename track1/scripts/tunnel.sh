#!/usr/bin/env bash
# Tunnel HTTPS public (cloudflared, sans compte) vers le proxy unique.
# L'URL est écrite dans data/.tunnel_url : la Scène l'affiche dans son QR code.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${EDGE_PORT:-8080}"
OUT="$ROOT/data/.tunnel_url"
if ! command -v cloudflared >/dev/null; then
  echo "cloudflared introuvable : https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/" >&2
  exit 1
fi
rm -f "$OUT"
trap 'rm -f "$OUT"' EXIT
echo "Ouverture du tunnel vers http://localhost:$PORT …"
cloudflared tunnel --no-autoupdate --url "http://localhost:$PORT" 2>&1 | while IFS= read -r line; do
  echo "$line"
  if [[ "$line" =~ (https://[a-z0-9-]+\.trycloudflare\.com) ]]; then
    url="${BASH_REMATCH[1]}"
    echo "$url" > "$OUT"
    echo ""
    echo "  ✅ URL publique : $url   (affichée dans le QR code de la Scène)"
    echo ""
  fi
done
