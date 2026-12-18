@echo off
rem Closes your desktop and brings the Windows taskbar back.
curl -s -X POST -H "content-type: application/json" -H "Origin: http://localhost:8737" -d "{\"do\":\"quit\"}" http://localhost:8737/shell
timeout /t 4 /nobreak >nul
python "%~dp0shell.py" --restore
