@echo off
rem Starts your desktop. Ctrl+Alt+D switches to normal Windows and back, any time.
cd /d "%~dp0"
wscript "%~dp0Switch desktop.vbs" start
