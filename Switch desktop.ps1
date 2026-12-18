# One switch for both ways: your desktop on, or normal Windows. Works even if your desktop has stopped.
$here = Split-Path -Parent $MyInvocation.MyCommand.Path; $site = 'http://localhost:8737'; $mark = Join-Path $here 'starting.tmp'
$on = $false; try { $null = Invoke-WebRequest "$site/state" -UseBasicParsing -TimeoutSec 3; $on = $true } catch {}
if ($on) {
  if ($args -notcontains 'start') { try { $null = Invoke-WebRequest "$site/shell" -Method Post -ContentType 'application/json' -Headers @{ Origin = $site } -Body '{"do":"toggle"}' -UseBasicParsing -TimeoutSec 5 } catch {} }
  exit
}
# Starting takes about ten seconds, so a second press meanwhile does nothing
if ((Test-Path $mark) -and ((Get-Date) - (Get-Item $mark).LastWriteTime).TotalSeconds -lt 20) { exit }
Set-Content $mark 'starting'
Start-Process node -ArgumentList 'serve.mjs --shell' -WorkingDirectory $here -WindowStyle Hidden
