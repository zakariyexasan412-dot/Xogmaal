@echo off
title Zaakir System - Cloudflare Tunnel (Online Link)
color 0B
echo.
echo  ╔═══════════════════════════════════════════════════╗
echo  ║   ZAAKIR SCHOOL SYSTEM - CLOUDFLARE TUNNEL       ║
echo  ║   Nidaamkaaga waxaa laga helayaa internet-ka     ║
echo  ╚═══════════════════════════════════════════════════╝
echo.
echo  [1] Hubi in server-ka shaqaynayo (START_SERVER.bat)
echo  [2] Ka dib bark baadhankan si aad u hesho link-kaaga
echo.
echo  Suganaaya link-ka... (10-20 ilbiriqsi)
echo.
"%~dp0cloudflared.exe" tunnel --url http://localhost:3000 --no-autoupdate
pause
