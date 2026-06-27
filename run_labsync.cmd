@echo off
setlocal
set LABSYNC_ROOT=%~dp0
set DIST_ENTRY=%LABSYNC_ROOT%dist\index.js
if not exist "%DIST_ENTRY%" (
  echo dist\index.js is missing. Run "npm install" and "npm run build" first. 1>&2
  exit /b 1
)
chcp 65001 >nul
set LABSYNC_UTF8_CONSOLE=1
node "%DIST_ENTRY%"
endlocal
