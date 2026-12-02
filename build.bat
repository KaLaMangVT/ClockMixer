@echo off
rem ClockMixer - normal build: portable .exe + installer (output in dist\)
cd /d "%~dp0"
if not exist node_modules call npm install || goto :fail
call npm run build || goto :fail
echo.
echo Done. Files are in the dist folder.
pause
exit /b 0
:fail
echo Build failed.
pause
exit /b 1
