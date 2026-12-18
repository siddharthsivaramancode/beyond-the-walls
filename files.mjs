// Opens File Explorer next to the Code box, and works out what was dragged out of it.
// A web page only learns the name of a dropped file, so Explorer is asked which of its selected items has that name.
import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

const run = (code, input = '') => new Promise((resolve, reject) => {
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(`$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8\n${code}`, 'utf16le').toString('base64')], { windowsHide: true });
  let out = ''; const timer = setTimeout(() => p.kill(), 15000); p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => { out += d; }); p.on('error', reject); p.on('close', () => { clearTimeout(timer); resolve(out); }); p.stdin.on('error', () => {}); p.stdin.end(input);
});

// `room` is the free part of the screen, in real pixels, so the window never covers the box you drop on
export async function explore(folder, room) {
  const [x, y, w, h] = room.map(v => Math.round(+v)); if (![x, y, w, h].every(Number.isFinite) || w < 300 || h < 250) throw new Error('failed');
  const dir = Buffer.from(folder, 'utf8').toString('base64');
  const out = await run(`$dir=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${dir}'));$sh=New-Object -ComObject Shell.Application
$old=@($sh.Windows()|%{$_.HWND});$sh.Open($dir)
for($i=0;$i -lt 50;$i++){Start-Sleep -Milliseconds 100;$n=@($sh.Windows()|?{$old -notcontains $_.HWND})[0];if($n){$n.Left=${x};$n.Top=${y};$n.Width=${w};$n.Height=${h};'ok';break}}`);
  return out.includes('ok');
}

const SEEN = `$sh=New-Object -ComObject Shell.Application
$r=@(foreach($w in $sh.Windows()){try{$d=$w.Document;@{dir=[string]$d.Folder.Self.Path;picked=@($d.SelectedItems()|%{[string]$_.Path})}}catch{}})
ConvertTo-Json -Compress -Depth 4 -InputObject $r`;
export async function dropped(items) {
  let open = []; try { open = JSON.parse(await run(SEEN)); } catch {}
  const tries = [...open.flatMap(o => o.picked || []), ...open.filter(o => /^[a-z]:\\|^\\\\/i.test(o.dir || '')).flatMap(o => items.map(i => join(o.dir, basename(i.name))))], found = [];
  for (const i of items) for (const path of tries) {
    if (basename(path).toLowerCase() !== i.name.toLowerCase()) continue;
    const s = await stat(path).catch(() => null), dir = !!s?.isDirectory();
    // Two files can share a name, so a file's size has to match as well
    if (!s || dir !== !!i.dir || (!dir && s.size !== i.size)) continue;
    found.push({ path, dir, parent: dirname(path) }); break;
  }
  return found;
}
