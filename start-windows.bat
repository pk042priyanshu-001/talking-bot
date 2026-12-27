@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Please install Node.js from https://nodejs.org and run this again. & pause & exit /b 1)
start "" chrome http://localhost:5178
node server.mjs
pause
