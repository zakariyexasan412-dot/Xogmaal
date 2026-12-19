@echo off
chcp 65001 >nul
title XOGMAAL - ARAG IP ADDRESS-KA SERVER-KA
color 0A
cls

echo =======================================================
echo         IP ADDRESS-KA PC-KA (SERVER-KA DHEXE)
echo =======================================================
echo.
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4 Address"') do (
    echo   👉  http://%%a:3000
)
echo.
echo =======================================================
echo USB-ka marka aad rabto inaad ku xirto IP-gan ka sii:
echo Execute 'USB_XIRIIR_SETUP.bat' on USB and enter this IP!
echo =======================================================
echo.
pause
