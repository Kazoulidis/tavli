@echo off
rem Builds both versions of the Tavli Android app (see README.md, "Android app"):
rem   dist\tavli-android-selfhost.apk   self-host version (offline or connected to your server), app.tavliscore.selfhost
rem   dist\tavli-android-play.apk       Google Play version (offline only), for testing on a phone, app.tavliscore
rem   dist\tavli-play.aab               the same Play version as the bundle Google Play takes for upload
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
rem Two separate runs: all three tasks in one run ran this PC out of memory.
call "%~dp0android\gradlew.bat" :app:assembleSelfhostRelease --console=plain --no-daemon || goto :fail
call "%~dp0android\gradlew.bat" :app:assemblePlayRelease :app:bundlePlayRelease --console=plain --no-daemon || goto :fail
if not exist "..\dist" mkdir "..\dist"
copy /y "app\build\outputs\apk\selfhost\release\app-selfhost-release.apk" "..\dist\tavli-android-selfhost.apk" >nul || goto :fail
copy /y "app\build\outputs\apk\play\release\app-play-release.apk" "..\dist\tavli-android-play.apk" >nul || goto :fail
copy /y "app\build\outputs\bundle\playRelease\app-play-release.aab" "..\dist\tavli-play.aab" >nul || goto :fail

echo.
echo   Built dist\tavli-android-selfhost.apk  (self-host version: offline or connected to your server)
echo         dist\tavli-android-play.apk      (Google Play version, offline only, for testing)
echo         dist\tavli-play.aab              (the Play version for uploading to Google Play)
echo   Copy an APK to your phone and open it to install (allow installs from that app when asked).
echo.
pause
goto :eof

:fail
echo.
echo The app was not built. See the messages above.
pause
exit /b 1
