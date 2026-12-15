$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
function Fail($Message) { Write-Host "ERROR: $Message" -ForegroundColor Red; exit 1 }

if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command npm -ErrorAction SilentlyContinue)) {
  Fail "Instala Node.js 20 LTS o superior desde https://nodejs.org/ y vuelve a ejecutar este script."
}
$nodeVersion = (& node -p "process.versions.node").Trim()
if ([int]($nodeVersion.Split('.')[0]) -lt 20) { Fail "Se requiere Node.js 20 o superior. Detectado: $nodeVersion" }

$envPath = Join-Path $Root '.env'
if (-not (Test-Path $envPath)) {
  Copy-Item (Join-Path $Root '.env.example') $envPath
  Write-Host "Se creó .env desde .env.example."
} else { Write-Host "Se conserva el .env existente." }

$envText = Get-Content $envPath -Raw
if ($envText -match '(?m)^DATABASE_URL=postgresql://usuario:password@host:5432/base\s*$') {
  Write-Host "Crea previamente la base PostgreSQL local y un usuario para el bot (por ejemplo, proyecto_cacas y bot_user)."
  $dbUrl = Read-Host "URL PostgreSQL (ej. postgresql://bot_user:CLAVE@localhost:5432/proyecto_cacas)"
  if ($dbUrl -notmatch '^postgres(ql)?://[^\s]+$') { Fail "La URL no parece una conexión PostgreSQL válida." }
  $envText = [regex]::Replace($envText, '(?m)^DATABASE_URL=.*$', [System.Text.RegularExpressions.MatchEvaluator]{ param($m) "DATABASE_URL=$dbUrl" })
  Set-Content -Path $envPath -Value $envText -Encoding UTF8
} else { Write-Host "DATABASE_URL ya está configurada; no se modifica." }

$authDir = Join-Path $Root 'data\whatsapp-auth'
New-Item -ItemType Directory -Force -Path $authDir | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Root 'data\backups') | Out-Null
$envText = Get-Content $envPath -Raw
$envText = [regex]::Replace($envText, '(?m)^WHATSAPP_AUTH_DIR=.*$', 'WHATSAPP_AUTH_DIR=./data/whatsapp-auth')
$envText = [regex]::Replace($envText, '(?m)^DATABASE_SSL=.*$', 'DATABASE_SSL=false')
$envText = [regex]::Replace($envText, '(?m)^TZ=.*$', 'TZ=America/Montevideo')
Set-Content -Path $envPath -Value $envText -Encoding UTF8

Write-Host "Instalando dependencias..." -ForegroundColor Cyan
& npm install
if ($LASTEXITCODE -ne 0) { Fail "npm install falló." }
Write-Host "Verificando sintaxis..." -ForegroundColor Cyan
& npm run check
if ($LASTEXITCODE -ne 0) { Fail "La verificación de sintaxis falló." }
Write-Host "Aplicando migraciones PostgreSQL..." -ForegroundColor Cyan
& npm run migrate
if ($LASTEXITCODE -ne 0) { Fail "No se pudo conectar a PostgreSQL. Revisa DATABASE_URL y que el servicio esté iniciado." }

Write-Host "Configuración local completada." -ForegroundColor Green
Write-Host "Completa WHATSAPP_GROUP_JID y WHATSAPP_ADMIN_JID en .env cuando tengas esos identificadores."
Write-Host "Prueba con npm start y luego ejecuta scripts\install-autostart.ps1."
