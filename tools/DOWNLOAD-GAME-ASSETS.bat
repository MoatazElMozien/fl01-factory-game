@echo off
title FL-01 Factory Game - asset downloader
echo Downloading the CC0 assets for the FL-01 Factory Game into D:\Facilities project\game assets
echo This takes a few minutes. You can run it again any time: it skips what is already downloaded.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Download-FL01-Assets.ps1"
echo.
pause
