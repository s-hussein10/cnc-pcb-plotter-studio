@echo off
title CNC Plotter Studio
cd /d "%~dp0"
echo Starting CNC Plotter Studio on http://127.0.0.1:8787 ...
start "" http://127.0.0.1:8787
node server.js
pause
