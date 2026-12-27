@echo off
setlocal
title TikControl - Windows controller
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 or newer from https://nodejs.org/ then reopen this file.
  pause
  exit /b 1
)
node.exe "%~dp0TikControl.cjs"
echo.
pause
