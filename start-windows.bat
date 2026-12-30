@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Please install Node.js from https://nodejs.org and run this again. & pause & exit /b 1)
rem Laptops with two graphics chips: Chrome picks the weak one and her brain crashes. This flag picks the strong one.
rem It only works in a Chrome of its own, so she gets a separate profile (her chats are kept there).
start "" chrome --user-data-dir="%LOCALAPPDATA%\talking-bot-chrome" --force_high_performance_gpu --no-first-run --no-default-browser-check "http://localhost:5178/?ctx=4096"
node server.mjs
pause
