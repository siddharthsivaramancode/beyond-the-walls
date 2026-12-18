# Makes your desktop start when you sign in. To undo it, delete the "Beyond the Walls" shortcut from your Startup folder.
$s = (New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup') + '\Beyond the Walls.lnk')
$s.TargetPath = Join-Path $PSScriptRoot 'Start desktop.cmd'
$s.WorkingDirectory = $PSScriptRoot
$s.WindowStyle = 7
$s.Save()
Get-Item ([Environment]::GetFolderPath('Startup') + '\Beyond the Walls.lnk') | Select-Object FullName, Length
