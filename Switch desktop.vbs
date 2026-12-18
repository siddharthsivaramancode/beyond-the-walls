' Runs the switch without a black window popping up
Set f = CreateObject("Scripting.FileSystemObject")
extra = "" : If WScript.Arguments.Count > 0 Then If WScript.Arguments(0) = "start" Then extra = " start"
CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -File """ & f.GetParentFolderName(WScript.ScriptFullName) & "\Switch desktop.ps1""" & extra, 0, False
