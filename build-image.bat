@echo off
rem Builds the Tavli Docker image on this PC (no Docker needed) and saves it as
rem dist\tavli-image-arm64.tar, ready for Portainer: Images ^> Import.
rem
rem   build-image.bat          linux/arm64 (Oracle Ampere VPS)
rem   build-image.bat amd64    linux/amd64 (Intel/AMD servers)

setlocal
cd /d "%~dp0"
title Tavli Score - build image

set "ARCH=arm64"
if /i "%~1"=="amd64" set "ARCH=amd64"

where node >nul 2>nul || (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and try again.
  goto :fail
)
if not exist "node_modules\" (
  echo Installing dependencies...
  call npm ci || goto :fail
)

set "NEXT_TELEMETRY_DISABLED=1"
node scripts\build-image.mjs --arch %ARCH% --tag tavli:latest || goto :fail

echo.
echo   Image saved to dist\tavli-image-%ARCH%.tar
echo   In Portainer: Images ^> Import, upload that file, then deploy
echo   docker-compose.yml as a stack. See README.md.
echo.
pause
goto :eof

:fail
echo.
echo The image was not built. See the messages above.
pause
exit /b 1
