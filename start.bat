@echo off
chcp 65001 >nul
title OSManager
echo Запуск OSManager...
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js не найден. Установите Node.js с https://nodejs.org/
  pause
  exit /b 1
)
start "" http://localhost:8080
node "%~dp0server.js"
pause