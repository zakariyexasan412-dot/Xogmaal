@echo off
title Xogmaal - Mobile Link
cls
echo.
echo ================================================
echo     XOGMAAL - LINKIGA TALEEFANKA
echo ================================================
echo.
echo Linkigan fur taleefankaaga (Mobile Browser):
echo.

for /f "tokens=2 delims=:" %%A in ('ipconfig ^| findstr /i "IPv4" ^| findstr /v "127.0.0.1"') do (
    set RAW=%%A
    call :trim
    echo    http://%IP%:3000/mobile_index.html
    echo.
    goto :done
)
:trim
set IP=%RAW: =%
goto :eof
:done

echo ================================================
echo  Xusuusin:
echo  - Computerka iyo taleefanku waa in ay ISLA
echo    WiFi/Network-ka la yihiin
echo  - Server-ku waa in uu shidan yahay (port 3000)
echo ================================================
echo.
pause
