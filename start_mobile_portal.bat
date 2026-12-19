@echo off
echo ================================================
echo   XOGMAAL MANAGEMENT SYSTEM - Mobile Portal
echo ================================================
echo.

:: Kill any existing node processes on port 3000
echo [1/4] Joojinaya server-kii hore...
for /f "tokens=5" %%a in ('netstat -ano 2^>nul ^| findstr :3000 ^| findstr LISTENING') do (
    taskkill /PID %%a /F >nul 2>&1
)

:: Change to project directory
cd /d "%~dp0"

:: Start the CORRECT MySQL server
echo [2/4] Bilaabaya Xogmaal MySQL Server (server/server.js)...
start "Xogmaal MySQL Server" /min node server/server.js

:: Wait for server to start
timeout /t 4 /nobreak >nul

:: Show network IP for mobile access
echo [3/4] IP-ga Taleefanka...
for /f "tokens=2 delims=:" %%i in ('ipconfig ^| findstr /i "IPv4" ^| findstr /v "127.0.0.1"') do (
    set IP=%%i
    goto :found
)
:found
set IP=%IP: =%
echo.
echo ================================================
echo   SERVER WAA SHIDAN YAHAY
echo ================================================
echo.
echo   COMPUTERKA (PC):
echo   http://localhost:3000/mobile_index.html
echo.
echo   TALEEFANKA (Mobile) - Isticmaal link-gan:
echo   http://%IP%:3000/mobile_index.html
echo.
echo   (Hubi in WiFi-ga taleefanka iyo computerku ay midka
echo    ka yihiin - isla network-ka ah)
echo ================================================
echo.

:: Open mobile portal in browser on this PC
echo [4/4] Furayaa Mobile Portal PC-ga...
start "" "http://localhost:3000/mobile_index.html"

pause
