#!/usr/bin/env bash
# HTTPS sur le réseau local, sans rien installer : certificat auto-signé (openssl) pour le
# proxy unique (port 8443). L'iPhone n'autorise l'accéléromètre qu'en HTTPS : sur le téléphone,
# accepter l'avertissement une fois (« Afficher les détails » → « visiter ce site web »).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
IP="$(hostname -I | awk '{print $1}')"
mkdir -p "$ROOT/certs"
openssl req -x509 -newkey rsa:2048 -nodes -days 30 \
  -keyout "$ROOT/certs/local-key.pem" -out "$ROOT/certs/local.pem" \
  -subj "/CN=Deezy local" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1,IP:$IP" >/dev/null 2>&1
echo "Certificat écrit dans certs/ (localhost, $IP). Relancer make dev : https://$IP:8443"
