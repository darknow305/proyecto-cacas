$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $Root '.env'
if (-not (Test-Path $envPath)) { throw "No existe .env. Ejecuta primero scripts\setup-windows.ps1." }
$envText = Get-Content $envPath -Raw
if ($envText -match '(?m)^DATABASE_URL=postgresql://usuario:password@host:5432/base\s*$') {
  throw "DATABASE_URL sigue siendo el valor de ejemplo. Configura PostgreSQL antes de activar el inicio automático."
}
$startup = [Environment]::GetFolderPath('Startup')
$linkPath = Join-Path $startup 'Proyecto Cacas Bot.lnk'
$target = Join-Path $Root 'start-bot.cmd'
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($linkPath)
$link.TargetPath = $env:ComSpec
$link.Arguments = '/c "' + $target + '"'
$link.WorkingDirectory = $Root
$link.Description = 'Inicia automáticamente el bot Proyecto Cacas'
$link.WindowStyle = 7
$link.Save()
Write-Host "Inicio automático instalado para el usuario actual." -ForegroundColor Green
Write-Host "El bot se iniciará al iniciar sesión en Windows."
