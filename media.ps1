# Says which song is playing, and plays, pauses or skips in the app you picked: Liner or Spotify.
$ErrorActionPreference='Stop'; [Console]::OutputEncoding=New-Object Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$as=[WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'}|select -First 1
function Wait-Op($op,$type){$t=$as.MakeGenericMethod($type).Invoke($null,@($op)); [void]$t.Wait(4000); $t.Result}
[void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
[void][Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
$mgr=Wait-Op ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$last='';$song='';$art='';$want='liner';$other=@{liner='spotify';spotify='liner'};$was=@{liner=$false;spotify=$false}
$in=New-Object IO.StreamReader ([Console]::OpenStandardInput());$line=$in.ReadLineAsync();$next=[DateTime]::MinValue
function Is-On($s){$s -and "$($s.GetPlaybackInfo().PlaybackStatus)" -eq 'Playing'}
while($true){
  try{
    $cmd=''
    if($line.Wait(200)){ if($null -eq $line.Result){exit}; $cmd=$line.Result.Trim(); $line=$in.ReadLineAsync() }
    elseif([DateTime]::Now -lt $next){continue}
    $next=[DateTime]::Now.AddMilliseconds(1200)
    $all=@($mgr.GetSessions()); $by=@{}; foreach($n in 'liner','spotify'){$by[$n]=$all|?{$_.SourceAppUserModelId -match $n}|select -First 1}
    if($cmd -match '^pick (liner|spotify)$'){
      $to=$matches[1]
      # Hand the music over: pause the one that is playing and carry on in the other
      if(Is-On $by[$other[$to]]){ if($by[$to]){[void]$by[$other[$to]].TryPauseAsync(); [void]$by[$to].TryPlayAsync()} }
      $want=$to; $was.liner=$true; $was.spotify=$true
    }elseif($cmd -and $by[$want]){
      if($cmd -eq 'play'){[void]$by[$want].TryTogglePlayPauseAsync()}elseif($cmd -eq 'next'){[void]$by[$want].TrySkipNextAsync()}elseif($cmd -eq 'prev'){[void]$by[$want].TrySkipPreviousAsync()}
    }
    if($cmd){Start-Sleep -Milliseconds 250;$next=[DateTime]::Now.AddMilliseconds(350)}
    # If you start the other app yourself, show that one
    else{$o=$other[$want]; if((Is-On $by[$o]) -and -not $was[$o] -and -not (Is-On $by[$want])){$want=$o}; foreach($n in 'liner','spotify'){$was[$n]=[bool](Is-On $by[$n])}}
    $s=$by[$want]; $o=@{event='media';player=$want;ready=[bool]$s;title='';artist='';playing=$false}
    if($s){
      $p=Wait-Op ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $o.title="$($p.Title)";$o.artist="$($p.Artist)";$o.playing=[bool](Is-On $s)
      $id=$want+'|'+$o.title+'|'+$o.artist
      if($id -ne $song){$art='';if($p.Thumbnail){try{$r=Wait-Op ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType]);$n=[System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($r);$m=New-Object IO.MemoryStream;$n.CopyTo($m);if($m.Length -lt 3000000){$art=[Convert]::ToBase64String($m.ToArray())};$n.Dispose();$m.Dispose()}catch{}};$song=$id;$o.art=$art}
    }else{$song=''}
    $key="$want|$($o.ready)|$($o.title)|$($o.artist)|$($o.playing)"
    if($key -ne $last){$last=$key;[Console]::Out.WriteLine((ConvertTo-Json -Compress $o));[Console]::Out.Flush()}
  }catch{Start-Sleep -Milliseconds 400}
}
