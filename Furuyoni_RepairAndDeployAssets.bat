@echo off
setlocal
set "ROOT=%~dp0"
set "TIMELINE_ROOT=C:\Users\fragi\Desktop\doc\furuyoni-timeline"
set "COMMONS_ROOT=C:\Users\fragi\Desktop\furuyoni_commons_re\furuyoni_re"

echo [1/2] 現行カード画像とタロット画像をFirebase公開フォルダへ同期します。
pwsh -NoProfile -ExecutionPolicy Bypass -File "%ROOT%tools\sync_current_card_assets.ps1" -RepoRoot "%ROOT%" -TimelineRoot "%TIMELINE_ROOT%" -CommonsRoot "%COMMONS_ROOT%"
if errorlevel 1 goto failed

if not exist "%TIMELINE_ROOT%\firebase.json" (
  echo Firebaseプロジェクトが見つかりません: %TIMELINE_ROOT%
  goto failed
)

echo [2/2] Firebase Hostingだけを再デプロイします。
pushd "%TIMELINE_ROOT%"
call npx --yes firebase-tools deploy --only hosting --project furuyoni-diary-1918f --non-interactive
if errorlevel 1 (
  popd
  goto failed
)
popd

echo.
echo カード画像の同期とFirebase Hostingの再デプロイが完了しました。
pause
exit /b 0

:failed
echo.
echo 処理を中止しました。上に表示された不足ファイルまたはエラーを確認してください。
pause
exit /b 1
