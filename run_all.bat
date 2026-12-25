@echo off
setlocal
set "APP_ROOT=%~dp0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%APP_ROOT%scripts\ensure_services.ps1"
exit /b %ERRORLEVEL%