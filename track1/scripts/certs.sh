#!/usr/bin/env bash
# Option réseau local : certificats HTTPS de confiance avec mkcert.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if ! command -v mkcert >/dev/null; then
  echo "mkcert n'est pas installé : https://github.com/FiloSottile/mkcert#installation"
  echo "Sinon, utilisez 'make tunnel' (recommandé, aucune installation sur les téléphones)."
  exit 1
fi
IP="$(hostname -I | awk '{print $1}')"
mkdir -p "$ROOT/certs"
mkcert -install
mkcert -cert-file "$ROOT/certs/deezy.pem" -key-file "$ROOT/certs/deezy-key.pem" localhost 127.0.0.1 "$IP"
echo "Certificats écrits dans certs/. Installez le rootCA ($(mkcert -CAROOT)) sur les téléphones,"
echo "puis lancez : next dev --experimental-https --experimental-https-key certs/deezy-key.pem --experimental-https-cert certs/deezy.pem"
