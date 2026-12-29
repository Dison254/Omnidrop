<#
.SYNOPSIS
  Starts an ngrok HTTPS tunnel on port 8080 for Safaricom Daraja M-Pesa callbacks
  and updates MPESA_CALLBACK_BASE_URL in backend/.env automatically.
#>

param(
  [int]$Port = 8080
)

$ErrorActionPreference = "Stop"
$backendDir = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $backendDir ".env"

if (-not (Get-Command ngrok -ErrorAction SilentlyContinue)) {
  Write-Error "ngrok is not installed. Install with: winget install Ngrok.Ngrok"
  exit 1
}

function Get-NgrokHttpsUrl {
  try {
    $res = Invoke-RestMethod -Uri "http://127.0.0.1:4040/api/tunnels" -TimeoutSec 2
    $tunnel = $res.tunnels | Where-Object { $_.public_url -like "https://*" } | Select-Object -First 1
    return $tunnel.public_url
  } catch {
    return $null
  }
}

$publicUrl = Get-NgrokHttpsUrl
if (-not $publicUrl) {
  Write-Host "Starting ngrok http $Port..."
  Start-Process -FilePath "ngrok" -ArgumentList "http", "$Port" -WindowStyle Minimized
  for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Milliseconds 500
    $publicUrl = Get-NgrokHttpsUrl
    if ($publicUrl) { break }
  }
}

if (-not $publicUrl) {
  Write-Error "Could not read ngrok tunnel URL from http://127.0.0.1:4040. Run 'ngrok config add-authtoken <YOUR_TOKEN>' first if you haven't yet."
  exit 1
}

if (Test-Path $envFile) {
  $lines = Get-Content $envFile
  $updated = $false
  $newLines = foreach ($line in $lines) {
    if ($line -match '^MPESA_CALLBACK_BASE_URL=') {
      $updated = $true
      "MPESA_CALLBACK_BASE_URL=$publicUrl"
    } else {
      $line
    }
  }
  if (-not $updated) {
    $newLines += "MPESA_CALLBACK_BASE_URL=$publicUrl"
  }
  [System.IO.File]::WriteAllLines($envFile, $newLines, [System.Text.UTF8Encoding]::new($false))
  Write-Host "Updated backend/.env -> MPESA_CALLBACK_BASE_URL=$publicUrl" -ForegroundColor Green
} else {
  Write-Warning "backend/.env not found. Set MPESA_CALLBACK_BASE_URL=$publicUrl manually."
}

Write-Host ""
Write-Host "ngrok HTTPS URL : $publicUrl" -ForegroundColor Cyan
Write-Host "Inspector UI    : http://127.0.0.1:4040"
Write-Host "Restart your Go backend now: cd backend; go run ./cmd/api"
