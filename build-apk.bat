@echo off
rem Builds the Tavli Android app (see README.md, "Android app"), app.tavliscore:
rem   dist\tavli-android.apk   to install on a phone directly
rem   dist\tavli.aab           the bundle Google Play takes for upload
rem One app for everyone: offline by default, own server under Settings - Advanced.
rem
rem   build-apk.bat upload   also attaches dist\tavli-android.apk to the GitHub release of the version
rem                          in package.json (tag vX.Y.Z; push the tag first). Needs GitHub CLI, signed in
rem                          once with: gh auth login
rem Uses the JDK and Android SDK in E:\Android (see README.md).
rem
rem The first run creates a signing key in android\tavli-release.jks.
rem KEEP A COPY OF THAT FILE AND android\keystore.properties SOMEWHERE SAFE:
rem Android only installs app updates signed with the same key.

setlocal
cd /d "%~dp0android"
title Tavli Score - build Android app

if not defined TAVLI_ANDROID set "TAVLI_ANDROID=E:\Android"
set "JAVA_HOME=%TAVLI_ANDROID%\jdk21"
set "ANDROID_HOME=%TAVLI_ANDROID%\sdk"
if not exist "%JAVA_HOME%\bin\java.exe" (
  echo JDK not found in %JAVA_HOME%. Set TAVLI_ANDROID to the folder holding jdk21 and sdk.
  goto :fail
)
if not exist "local.properties" (
  >local.properties echo sdk.dir=%ANDROID_HOME:\=/%
)

if exist "keystore.properties" goto :build
echo Creating the app's signing key...
for /f %%p in ('powershell -NoProfile -Command "[guid]::NewGuid().ToString('N')"') do set "KEYPASS=%%p"
if not defined KEYPASS goto :fail
"%JAVA_HOME%\bin\keytool.exe" -genkeypair -keystore tavli-release.jks -alias tavli -keyalg RSA -keysize 2048 -validity 36500 -storepass %KEYPASS% -keypass %KEYPASS% -dname "CN=Tavli Score" >nul 2>&1 || goto :fail
>keystore.properties echo storeFile=tavli-release.jks
>>keystore.properties echo storePassword=%KEYPASS%
>>keystore.properties echo keyAlias=tavli
>>keystore.properties echo keyPassword=%KEYPASS%
echo.
echo   A signing key was created: android\tavli-release.jks and android\keystore.properties
echo   Back both up now. Without them you cannot install updates over this version.
echo.

:build
rem --no-daemon: Gradle exits when the build is done instead of keeping ~3 GB of memory busy
rem (that starved the website's image build of memory).
rem Two separate runs: both tasks in one run can run this PC out of memory.
call "%~dp0android\gradlew.bat" :app:assembleRelease --console=plain --no-daemon || goto :fail
call "%~dp0android\gradlew.bat" :app:bundleRelease --console=plain --no-daemon || goto :fail
if not exist "..\dist" mkdir "..\dist"
copy /y "app\build\outputs\apk\release\app-release.apk" "..\dist\tavli-android.apk" >nul || goto :fail
copy /y "app\build\outputs\bundle\release\app-release.aab" "..\dist\tavli.aab" >nul || goto :fail

echo.
echo   Built dist\tavli-android.apk  (install on a phone)
echo         dist\tavli.aab          (for uploading to Google Play)
if /i "%~1"=="upload" call :upload || goto :fail
echo   Copy the APK to your phone and open it to install (allow installs from that app when asked).
echo.
pause
goto :eof

:upload
set "GH=gh"
where gh >nul 2>&1 || set "GH=%ProgramFiles%\GitHub CLI\gh.exe"
for /f "usebackq delims=" %%v in (`node -p "require('../package.json').version"`) do set "TAG=v%%v"
if not defined TAG (
  echo Could not read the version from package.json.
  exit /b 1
)
echo Uploading dist\tavli-android.apk to the GitHub release %TAG%...
"%GH%" release upload %TAG% "..\dist\tavli-android.apk" --clobber -R Kazoulidis/tavli || exit /b 1
echo   Attached to https://github.com/Kazoulidis/tavli/releases/tag/%TAG%
exit /b 0


:fail
echo.
echo The app was not built. See the messages above.
pause
exit /b 1
