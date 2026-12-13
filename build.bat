@echo off
rem Builds Project Qbusty into dist\Project Qbusty\Project Qbusty.exe (no installer).
rem Needs Node.js 20 or newer: https://nodejs.org
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org then run this again. & pause & exit /b 1)
node app\build.js
if errorlevel 1 (echo. & echo Build failed, see the messages above. & pause & exit /b 1)
echo.
explorer "dist\Project Qbusty"
pause
