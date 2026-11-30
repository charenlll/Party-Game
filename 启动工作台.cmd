@echo off
cd /d "%~dp0"
node character-server.cjs
if errorlevel 1 pause
