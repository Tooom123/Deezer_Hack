# Tunnel HTTPS public (cloudflared, sans compte) vers le proxy unique — équivalent Windows de tunnel.sh.
# L'URL est écrite dans data/.tunnel_url : la Scène l'affiche dans son QR code.
# Usage : powershell -ExecutionPolicy Bypass -File scripts/tunnel.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$port = if ($env:EDGE_PORT) { $env:EDGE_PORT } else { "8888" }
$out = Join-Path $root "data/.tunnel_url"
if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
  Write-Error "cloudflared introuvable : winget install --id Cloudflare.cloudflared"
}
Remove-Item $out -ErrorAction SilentlyContinue
Write-Host "Ouverture du tunnel vers http://localhost:$port ..."
try {
  $ErrorActionPreference = "Continue"
  & cloudflared tunnel --no-autoupdate --url "http://localhost:$port" 2>&1 | ForEach-Object {
    $line = "$_"
    Write-Host $line
    if ($line -match "(https://[a-z0-9-]+\.trycloudflare\.com)") {
      [IO.File]::WriteAllText($out, $Matches[1] + "`n")
      Write-Host ""
      Write-Host "  URL publique : $($Matches[1])   (affichée dans le QR code de la Scène)"
      Write-Host ""
    }
  }
} finally {
  Remove-Item $out -ErrorAction SilentlyContinue
}
