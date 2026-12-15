@echo off
setlocal
cd /d "%~dp0"
if not exist ".env" (
  echo No existe .env. Ejecuta primero scripts\setup-windows.ps1
  pause
  exit /b 1
)
:run
echo Iniciando Proyecto Cacas...
call npm start
set EXITCODE=%ERRORLEVEL%
echo El proceso termino con codigo %EXITCODE%. Se reintentara en 15 segundos.
timeout /t 15 /nobreak
goto run
