@echo off
title FirstMile - Fix Slow Frontend
color 0B

echo ============================================
echo   FirstMile Command Center - Quick Fix
echo   Restarting frontend if localhost feels slow
echo ============================================
echo.

cd /d "%~dp0"

echo [1/3] Checking current status...
docker stats --no-stream

echo.
echo [2/3] Restarting frontend container...
docker compose restart frontend

echo.
echo [3/3] Waiting for it to come back up...
:waitloop
timeout /t 2 /nobreak >nul
curl -s -o nul -w "" http://localhost:3001/ 2>nul
if errorlevel 1 goto waitloop

echo.
echo ============================================
echo   Done! Frontend restarted successfully.
echo   Open http://localhost:3001 and hard-refresh
echo   (Ctrl+Shift+R) if it still looks stale.
echo ============================================
echo.
pause
