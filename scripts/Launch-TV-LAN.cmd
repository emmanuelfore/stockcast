@echo off
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-StockDisplay.ps1" -OpenAdmin -LanMode
