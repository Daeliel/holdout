@echo off
rem The Holdout installer for Windows. Read installer\install.ps1 to see exactly what it does.
rem   install-windows.bat              install or repair
rem   install-windows.bat -DryRun      show every step without changing anything
rem   install-windows.bat -Uninstall   remove what the installer added (never your models)
setlocal
cd /d "%~dp0"
if not exist "%~dp0installer\install.ps1" (
  echo installer\install.ps1 is missing. Download the whole folder from https://github.com/Daeliel/holdout
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\install.ps1" %*
echo.
pause
