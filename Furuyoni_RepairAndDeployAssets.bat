@echo off
setlocal EnableExtensions

if /i not "%~1"=="--run" (
  start "Furuyoni Asset Repair" "%ComSpec%" /k ""%~f0" --run"
  exit /b
)
shift

set "ROOT=%~dp0"
set "TIMELINE_ROOT=C:\Users\fragi\Desktop\doc\furuyoni-timeline"
set "COMMONS_ROOT=C:\Users\fragi\Desktop\furuyoni_commons_re\furuyoni_re"

echo.
echo ==============================================
echo Furuyoni current asset repair
echo ==============================================
echo [1/2] Current cards and tarot images are synchronized.
echo.

if not exist "%ROOT%tools\sync_current_card_assets.ps1" (
  echo ERROR: tools\sync_current_card_assets.ps1 was not found.
  goto failed
)
if not exist "%TIMELINE_ROOT%\firebase.json" (
  echo ERROR: Timeline project was not found: %TIMELINE_ROOT%
  goto failed
)
if not exist "%COMMONS_ROOT%\tarots" (
  echo ERROR: Official Commons tarots folder was not found: %COMMONS_ROOT%\tarots
  goto failed
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%ROOT%tools\sync_current_card_assets.ps1" -RepoRoot "%ROOT%" -TimelineRoot "%TIMELINE_ROOT%" -CommonsRoot "%COMMONS_ROOT%"
if errorlevel 1 goto failed

echo.
echo [2/2] Local asset synchronization completed.
echo Firebase Hosting is not deployed automatically.
choice /C YN /M "Deploy Firebase Hosting now? (Y/N)"
if errorlevel 2 goto done
if errorlevel 1 goto deploy
goto done

:deploy
echo.
echo Deploying Firebase Hosting only.
pushd "%TIMELINE_ROOT%"
call npx --yes firebase-tools deploy --only hosting --project furuyoni-diary-1918f --non-interactive
set "DEPLOY_RESULT=%ERRORLEVEL%"
popd
if not "%DEPLOY_RESULT%"=="0" goto failed

echo.
echo SUCCESS: assets synchronized and Firebase Hosting deployed.
goto finish

:done
echo.
echo Local assets synchronized. Firebase Hosting was not changed.
goto finish

:finish
echo This command window will remain open. Type EXIT when finished.
pause
exit /b 0

:failed
echo.
echo ERROR: Asset repair/deploy did not complete.
echo Review the error above. This command window will remain open.
pause
exit /b 1
