# Puts the switch on your Windows desktop and in the Start menu, and starts your desktop when you sign in.
$here = Split-Path -Parent $MyInvocation.MyCommand.Path; $w = New-Object -ComObject WScript.Shell
function New-Switch($path, $extra, $key) { $s = $w.CreateShortcut($path); $s.TargetPath = "$env:SystemRoot\System32\wscript.exe"; $s.Arguments = '"' + $here + '\Switch desktop.vbs"' + $extra; $s.WorkingDirectory = $here; $s.IconLocation = "$env:SystemRoot\System32\imageres.dll,104"; if ($key) { $s.Hotkey = $key }; $s.Description = 'Switch between your desktop and normal Windows'; $s.Save(); "made $path" }
"startup before: " + (Test-Path ([Environment]::GetFolderPath('Startup') + '\Beyond the Walls.lnk'))
New-Switch ([Environment]::GetFolderPath('Desktop') + '\Switch desktop.lnk') '' 'CTRL+ALT+D'
New-Switch ([Environment]::GetFolderPath('Programs') + '\Switch desktop.lnk') '' ''
New-Switch ([Environment]::GetFolderPath('Startup') + '\Beyond the Walls.lnk') ' start' ''
"node: " + (Get-Command node).Source; "claude: " + (Get-Command claude -ErrorAction SilentlyContinue).Source
