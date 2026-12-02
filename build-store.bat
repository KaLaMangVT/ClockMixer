@echo off
rem ClockMixer - Microsoft Store build (.appx in dist\)
rem Fill build.appx identityName / publisher / publisherDisplayName in package.json first.
cd /d "%~dp0"
findstr /c:"REPLACE_WITH" package.json >nul && (
  echo Please fill the Partner Center identity values in package.json ^(build.appx^) first.
  pause
  exit /b 1
)
if not exist node_modules call npm install || goto :fail
call npm run build:store || goto :fail
echo.
echo Done. Upload the .appx from the dist folder in Partner Center.
pause
exit /b 0
:fail
echo Build failed.
pause
exit /b 1
