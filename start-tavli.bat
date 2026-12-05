@echo off
rem Tavli Score - run the web app locally on Windows without Docker.
rem
rem   start-tavli.bat        production build, like the Docker image (rebuilds each start)
rem   start-tavli.bat dev    development server with hot reload
rem
rem Settings come from .env.local (created on first run). Optional overrides,
rem set before calling: PORT (default 3000), TAVLI_HOST (default 127.0.0.1;
rem 0.0.0.0 lets phones on your Wi-Fi connect), TAVLI_NO_BROWSER=1.

setlocal
cd /d "%~dp0"
title Tavli Score

set "MODE=prod"
if /i "%~1"=="dev" set "MODE=dev"

where node >nul 2>nul || (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and try again.
  goto :fail
)
for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set "NODE_MAJOR=%%v"
if %NODE_MAJOR% LSS 22 (
  echo Node.js 22 or newer is required.
  node -v
  goto :fail
)

if not exist "node_modules\" (
  echo Installing dependencies, this takes a minute the first time...
  call npm ci || goto :fail
)

if not exist ".env.local" (
  echo Creating .env.local with a random session secret...
  node -e "const c=require('crypto');require('fs').writeFileSync('.env.local',['# Local testing settings for start-tavli.bat and npm run dev (git-ignored).','# A new database starts with the login admin / admin; change it under Account.','DATABASE_PATH=./data/local.db','AUTH_SECRET='+c.randomBytes(36).toString('base64url'),'PUBLIC_READ=false','TZ=Europe/Athens','NEXT_TELEMETRY_DISABLED=1',''].join('\n'))" || goto :fail
)

rem Load .env.local into this window.
for /f "usebackq eol=# tokens=1,* delims==" %%a in (".env.local") do set "%%a=%%b"
if not defined PORT set "PORT=3000"
if not defined TAVLI_HOST set "TAVLI_HOST=127.0.0.1"

rem Rebuilding while another copy runs would delete files that copy is using.
netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul && (
  echo Tavli already seems to be running on port %PORT%. Close that window first,
  echo or set a different PORT before starting this one.
  goto :fail
)

echo.
echo   Tavli Score  -  http://localhost:%PORT%
echo   A new database starts with username admin and password admin.
echo   Change both under Account after signing in.
echo   Press Ctrl+C to stop.
echo.

if not defined TAVLI_NO_BROWSER (
  start "" /min powershell -NoProfile -Command "Start-Sleep -Seconds 6; Start-Process 'http://localhost:%PORT%'"
)

if "%MODE%"=="dev" (
  call npm run dev -- --port %PORT% --hostname %TAVLI_HOST%
  goto :eof
)

echo Building the app...
call npm run build || goto :fail

rem The standalone server needs its static files, public folder and migrations beside it.
xcopy /E /I /Y /Q ".next\static" ".next\standalone\.next\static" >nul || goto :fail
xcopy /E /I /Y /Q "public" ".next\standalone\public" >nul || goto :fail
xcopy /E /I /Y /Q "drizzle" ".next\standalone\drizzle" >nul || goto :fail

rem The server runs from .next\standalone, so anchor a relative database path here.
if not "%DATABASE_PATH:~1,1%"==":" set "DATABASE_PATH=%CD%\%DATABASE_PATH:./=%"
set "NODE_ENV=production"
set "HOSTNAME=%TAVLI_HOST%"

pushd ".next\standalone"
node server.js
popd
goto :eof

:fail
echo.
echo Tavli Score did not start. See the messages above.
pause
exit /b 1
