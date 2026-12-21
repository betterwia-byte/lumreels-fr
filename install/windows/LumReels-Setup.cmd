@echo off
rem LumReels: bam dup file nay de cai LumReels tren Windows 10/11.
rem File nay chi chay install.ps1 nam CUNG THU MUC (giai nen ca file zip LumReels-Setup.zip truoc).
rem ExecutionPolicy Bypass chi ap dung cho tien trinh nay, khong doi cau hinh may. Cua so luon hien, khong tai gi them o buoc nay.
rem Tham so them truyen thang cho install.ps1, vd: LumReels-Setup.cmd -DryRun
setlocal
chcp 65001 >nul
set "PS1=%~dp0install.ps1"
if not exist "%PS1%" (
  echo.
  echo [X] Khong thay install.ps1 canh file nay.
  echo     Giai nen ca file LumReels-Setup.zip roi bam dup LumReels-Setup.cmd trong thu muc vua giai nen.
  echo     Tai lai: https://github.com/lumtekvn/lumreels/releases/latest
  echo.
  echo [X] install.ps1 not found next to this file. Extract LumReels-Setup.zip first, then run LumReels-Setup.cmd from that folder.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1%" %*
set "CODE=%ERRORLEVEL%"
echo.
pause
exit /b %CODE%
