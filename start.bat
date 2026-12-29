@echo off
title Sightloom - Launch Development Environment
echo ===================================================
echo   SIGHTLOOM - Launching Backend and Frontend
echo ===================================================

echo [1/3] Checking for port 8000 conflicts...
powershell -NoProfile -ExecutionPolicy Bypass -Command "& { $conns = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue; if ($conns) { foreach ($c in $conns) { $proc = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue; if ($proc -and $proc.Path -notlike '*Datavyn*') { Write-Host 'Freeing port 8000 from conflicting process: ' $proc.ProcessName ' (' $proc.Id ')'; Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue } } } }"

echo [2/3] Starting Sightloom FastAPI Backend on port 8000...
start "Sightloom Backend" cmd /k "cd /d %~dp0backend && call venv\Scripts\activate.bat && python run.py"

timeout /t 3 /nobreak >nul

echo [3/3] Starting Sightloom Frontend on port 5173...
start "Sightloom Frontend" cmd /k "cd /d %~dp0frontend && npm run dev"

echo.
echo Both services are starting!
echo Backend:  http://127.0.0.1:8000/docs
echo Frontend: http://localhost:5173/login
echo.
pause
