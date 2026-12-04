@echo off
setlocal
cd /d "%~dp0"
title Container Loader - Local Server
echo ============================================================
echo   Container Loading Calculator (portable / offline)
echo   Starting local server, please KEEP THIS WINDOW OPEN.
echo   URL: http://127.0.0.1:8788/container-loader.html
echo   If browser does not open automatically, open the URL above.
echo ============================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port 8788
echo.
echo Server stopped. Press any key to exit.
pause >nul
