@echo off
cd /d "%~dp0frontend"
echo Starting local Trading Terminal on http://localhost:5173 ...
pnpm.cmd run dev -- --port 5173
pause
