@echo off
rem Launcher LumReels: bat server (neu chua chay), doi cong 4400, mo trinh duyet. Logic o start.ps1.
rem Cua so PowerShell mo thu nho (khong an); server Node chay nen do start.ps1 mo.
start "LumReels" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
