@echo off
title Xogmaal Management System
setlocal enabledelayedexpansion

echo -----------------------------------------
echo    XOGMAAL MANAGEMENT SYSTEM
echo -----------------------------------------
echo.

:: Check for Local Node.js (Portable)
if exist "%~dp0runtime\node.exe" (
    set "NODE_EXE=%~dp0runtime\node.exe"
    echo [INFO] Using Local Node.js runtime...
) else (
    where node >nul 2>nul
    if %errorlevel% neq 0 (
        echo [ERROR] Node.js lama helin! (Node.js not found)
        echo Fadlan raac mid ka mid ah labadan tillaabo:
        echo 1. Ku rakib Node.js computer-kan (https://nodejs.org).
        echo 2. AMA soo dejiso nooca "Portable" oo ku rid folder-ka 'runtime'.
        echo.
        echo Riix 'Enter' si aad u akhriso Siday u Isticmaala (Instructions)...
        pause > nul
        start notepad "%~dp0SIDEE_U_ISTICMAALAA.md"
        exit /b
    )
    set "NODE_EXE=node"
)

:: Run Server and wait
echo [1/2] Starting server...
echo (Keep this window open while using the system)

:: Start browser after a small delay
start /b cmd /c "timeout /t 3 > nul && start http://localhost:3000"

:: Start the server
cd /d "%~dp0"
"%NODE_EXE%" server\server.js

echo.
echo -----------------------------------------
echo Server-ku waa istaagay. (Server stopped)
echo -----------------------------------------
pause
exit
