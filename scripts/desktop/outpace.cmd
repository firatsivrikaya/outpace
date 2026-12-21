@echo off
title Outpace
"%~dp0runtime\node.exe" "%~dp0start.mjs"
if errorlevel 1 pause
