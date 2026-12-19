@echo off
title Xogmaal School Management System - Server
color 0A
echo.
echo  ╔════════════════════════════════════════╗
echo  ║   XOGMAAL SCHOOL SYSTEM - SERVER       ║
echo  ║   Port: 3000   Mode: LOCAL DEV         ║
echo  ╚════════════════════════════════════════╝
echo.
cd /d "%~dp0server"
echo  Starting server...
echo  Open Main App at:    http://localhost:3000/index.html
echo  Open Mobile App at:  http://localhost:3000/mobile_portal.html
echo  Or from Mobile WiFi: http://[YOUR-COMPUTER-IP]:3000/mobile_portal.html
echo.
node server.js
pause
