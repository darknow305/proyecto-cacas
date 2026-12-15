$startup = [Environment]::GetFolderPath('Startup')
$link = Join-Path $startup 'Proyecto Cacas Bot.lnk'
if (Test-Path $link) { Remove-Item $link -Force; Write-Host 'Inicio automático desactivado.' -ForegroundColor Green }
else { Write-Host 'No se encontró el acceso directo.' }
