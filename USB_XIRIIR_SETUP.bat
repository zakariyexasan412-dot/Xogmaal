@echo off
chcp 65001 >nul
title XOGMAAL SYSTEM - USB SYNC SETUP
color 0B
cls

echo =======================================================
echo          XOGMAAL SYSTEM - USB TO LOCAL SERVER SETUP
echo =======================================================
echo.
echo Setup-kan wuxuu USB-ka Ugu Xirayaa PC-ka Local-ka ee MySQL-ku ku socdo.
echo.
echo Tusaale IP-ga PC-ka: 192.168.1.15
echo (Ka eeg IP-ga PC-ka dhexe ama ku qor 'ipconfig' cmd-ga PC-kaas)
echo.

set /p IP_ADDR="Geli IP Address-ka Server-ka Local-ka: "

if "%IP_ADDR%"=="" (
    echo.
    echo ❌ Fadlan IP sax ah geli!
    pause
    exit /b
)

echo {"serverUrl": "http://%IP_ADDR%:3000", "mode": "usb-client"} > usb_config.json

echo.
echo =======================================================
echo ✅ XIRIIRKA WAA LA KAYDIYAY!
echo USB-ku hadda wuxuu u xiriirayaa: http://%IP_ADDR%:3000
echo =======================================================
echo.
echo Guji badhanka si aad nidaamka uga furee Browser-ka...
pause

start "" "index.html"
