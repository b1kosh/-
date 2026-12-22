@echo off
title DEADSHIFT SERVER
cd /d "%~dp0"

echo ===================================
echo         DEADSHIFT SURVIVAL
echo ===================================
echo.

where node >nul 2>nul

if errorlevel 1 (
    echo Node.js is not installed.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo Installing dependencies...
    call npm.cmd install

    if errorlevel 1 (
        echo Installation failed.
        pause
        exit /b 1
    )
)

echo Starting server...

start "DEADSHIFT" /min cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:3030"

node server.js

pause