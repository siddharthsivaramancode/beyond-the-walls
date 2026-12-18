// Runs shell.py (the Windows side) and passes its news to the desktop and taskbar pages.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { appendFileSync, existsSync, readFileSync, statSync } from 'node:fs';

const SCRIPT = fileURLToPath(new URL('shell.py', import.meta.url));
const LIST = `[Console]::OutputEncoding=[Text.Encoding]::UTF8
$a=@(Get-StartApps|%{[pscustomobject]@{name=$_.Name;target='shell:AppsFolder\\'+$_.AppID;kind='app'}})
$d=@([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('CommonDesktopDirectory')|Select -Unique|%{Get-ChildItem -LiteralPath $_ -EA SilentlyContinue}|%{[pscustomobject]@{name=$(if($_.Extension -in '.lnk','.url'){$_.BaseName}else{$_.Name});target=$_.FullName;kind='desk'}})
ConvertTo-Json -Compress @($a+$d)`;

function list() {
  return new Promise((ok, bad) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', LIST], { windowsHide: true });
    let out = '';
    p.stdout.setEncoding('utf8').on('data', c => out += c);
    p.on('error', bad).on('close', () => { try { ok(JSON.parse(out)); } catch (e) { bad(e); } });
  });
}

const FAKE = process.argv.includes('--fake');
// A short record of anything odd, in shell.log
const LOG = new URL('shell.log', import.meta.url);
const say = (...w) => { console.log(...w); if (!FAKE) try { const big = existsSync(LOG) && statSync(LOG).size > 200000; if (!big) appendFileSync(LOG, `${new Date().toLocaleString('en')}  ${w.join(' ')}\n`); } catch {} };

// Our two Edge windows, in their own profile. Only this program can use the pipe. If it stops, Edge closes too.
const EDGE = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].map(p => `${p}\\Microsoft\\Edge\\Application\\msedge.exe`).find(existsSync);
function browser() {
  let pipe = null, buf = '', id = 0; const wait = new Map();
  const send = (method, params = {}) => new Promise((ok, bad) => {
    if (!pipe) return bad(new Error('no pipe')); const n = ++id; wait.set(n, m => m.error ? bad(new Error(m.error.message)) : ok(m.result));
    setTimeout(() => { if (wait.delete(n)) bad(new Error('slow')); }, 5000); pipe.write(JSON.stringify({ id: n, method, params }) + '\0');
  });
  // One at a time: the first window has to own the pipe before the second one opens
  let line = Promise.resolve();
  const launch = path => {
      const first = !pipe, p = spawn(EDGE, [`--app=http://localhost:8737${path}`, `--user-data-dir=${process.env.TEMP}\\crew-edge`, ...(first ? ['--remote-debugging-pipe'] : []),
        '--kiosk', '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-background-mode',
        '--disable-features=msEdgeSidebarV2,msUndersideButton,Translate,CalculateNativeWinOcclusion', '--autoplay-policy=no-user-gesture-required', '--hide-crash-restore-bubble',
        '--window-position=-9000,0', '--window-size=1200,700'], { stdio: first ? ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] : 'ignore' });
      p.on('error', e => say('edge:', e.message)); if (!first) return;
      pipe = p.stdio[3]; pipe.on('error', () => {}); p.stdio[4].on('error', () => {});
      p.on('close', () => { pipe = null; buf = ''; });
      p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; let i; while ((i = buf.indexOf('\0')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); const f = wait.get(m.id); wait.delete(m.id); f?.(m); } });
      return (async () => { for (let i = 0; i < 40; i++) { try { if ((await send('Target.getTargets')).targetInfos.some(x => x.type === 'page')) return; } catch { if (!pipe) return; } await new Promise(r => setTimeout(r, 250)); } })();
  };
  return {
    open: path => (line = line.then(() => launch(path)).catch(e => say('edge:', e.message))),
    // Takes the title bar away for real
    async bare(path) {
      const t = (await send('Target.getTargets')).targetInfos.find(x => x.type === 'page' && x.url.endsWith(path));
      const { windowId } = await send('Browser.getWindowForTarget', { targetId: t.targetId });
      await send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'fullscreen' } });
    },
    close: () => send('Browser.close').catch(() => {}),
  };
}

export function startShell() {
  const pages = new Set(), waiting = new Map(), icons = new Map();
  const edge = browser();
  let size = null, py, n = 0, quitting = false, fails = 0, windows = null, status = null, shown = true, apps = null, listed = 0;

  const tell = (name, data) => { const s = `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`; for (const r of pages) if (!(name === 'music' && r.writableLength > 4000)) r.write(s); };
  const restore = () => spawn('python', [SCRIPT, '--restore'], { windowsHide: true, stdio: 'ignore' });

  function run() {
    const began = Date.now();
    py = spawn('python', ['-u', SCRIPT, ...process.argv.filter(a => a === '--test' || a === '--fake')], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
    py.stdin.on('error', () => {});
    createInterface({ input: py.stdout }).on('line', line => {
      let m; try { m = JSON.parse(line); } catch { return; }
      if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); return; }
      if (m.event === 'open') return edge.open(m.path);
      if (m.event === 'bare') return void edge.bare(m.path).catch(e => say('edge:', e.message));
      if (FAKE && m.event === 'windows') return;
      if (m.event === 'windows') windows = m;
      if (m.event === 'status') status = m;
      if (m.event === 'shown') shown = m.on;
      if (m.event === 'note') say(m.text); else tell(m.event, m);
    });
    py.on('error', e => say('shell:', e.message));
    py.on('close', code => {
      edge.close();
      for (const done of waiting.values()) done({ error: 'stopped' });
      waiting.clear(); restore();
      if (quitting || code === 0) { if (!quitting) { say('shell: closed, normal Windows is back'); player?.kill(); setTimeout(() => process.exit(0), 1500); } return; }
      // If it keeps failing, leave normal Windows in place.
      fails = Date.now() - began < 20000 ? fails + 1 : 0;
      if (fails < 3) setTimeout(run, 1500); else say('shell: stopped after repeated errors');
    });
  }
  const send = m => py.stdin.write(JSON.stringify(m) + '\n');
  const ask = m => new Promise(done => {
    const id = ++n; waiting.set(id, done); send({ ...m, id });
    setTimeout(() => { if (waiting.delete(id)) done({ error: 'slow' }); }, 15000);
  });
  // The song that is playing, from Liner, Spotify or anything else
  let media = null, art = null, player;
  const listen = () => {
    player = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', readFileSync(new URL('media.ps1', import.meta.url), 'utf8')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    player.stdin.on('error', () => {});
    createInterface({ input: player.stdout }).on('line', l => { try { const m = JSON.parse(l); if ('art' in m) { art = m.art ? Buffer.from(m.art, 'base64') : null; } else if (!m.title) art = null; delete m.art; media = { ...m, art: art ? Date.now() : 0 }; tell('media', media); } catch { /* not a song line */ } });
    player.on('error', () => {});
  };
  listen();
  process.on('exit', () => player?.kill());
  const quit = () => { quitting = true; player?.kill(); send({ op: 'quit' }); setTimeout(edge.close, 600); setTimeout(() => process.exit(0), 2500); };
  process.on('SIGINT', quit).on('SIGTERM', quit);
  run();

  async function all(fresh) {
    if (!apps || (fresh && Date.now() - listed > 60000)) { listed = Date.now(); apps = await list(); }
    return apps;
  }

  all().catch(() => {});   // have the app list ready before the pages ask

  return {
    apps: async () => (await all(true)).map(({ name, kind, target }, i) => ({ i, name, kind, id: kind === 'app' ? target.slice(17) : '' })),
    follow(req, res) {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      pages.add(res);
      if (windows) res.write(`event: windows\ndata: ${JSON.stringify(windows)}\n\n`);
      if (media) res.write(`event: media\ndata: ${JSON.stringify(media)}\n\n`);
      if (size) res.write(`event: size\ndata: ${JSON.stringify(size)}\n\n`);
      if (status) res.write(`event: status\ndata: ${JSON.stringify(status)}\n\n`);
      res.write(`event: shown\ndata: ${JSON.stringify({ on: shown })}\n\n`);
      req.on('close', () => pages.delete(res));
    },
    art: () => art, tell,
    open: exe => !!windows?.list.some(w => w.exe === exe), playing: () => !!media?.playing,
    expect: () => { if (!FAKE) send({ op: 'expect' }); },   // a window is about to open
    async icon(q) {
      const w = q.has('h') && windows?.list.find(x => x.h === +q.get('h'));
      const target = w ? (w.app && !w.app.includes('\\') && (await all()).find(a => a.target === 'shell:AppsFolder\\' + w.app)?.target) || w.path : (await all())[+q.get('i')]?.target;
      if (!target) return null;
      if (!icons.has(target)) { const r = await ask({ op: 'icon', target }); if (r.png) icons.set(target, Buffer.from(r.png, 'base64')); }
      return icons.get(target);
    },
    // Pages can only do what is listed here, and can only open things from the app list.
    async act(b) {
      if (FAKE) {
        // The pretend computer keeps its own list of pretend windows
        const list = windows?.list ?? [], w = list.find(x => x.h === Number(b.h)), top = h => list.forEach(x => x.active = x.h === h);
        if (b.do === 'open') { const a = (await all())[+b.i]; if (!a) throw new Error('gone'); const h = 1000 + ++n; list.push({ h, title: a.name, exe: '', path: a.target, app: a.kind === 'app' ? a.target.slice(17) : '', min: false, big: false }); top(h); }
        else if (b.do === 'focus' && w) { w.min = false; top(w.h); }
        else if (b.do === 'minimize' && w) { w.min = true; w.active = false; }
        else if (b.do === 'big' && w) { w.big = !w.big; top(w.h); }
        else if (b.do === 'close' && w) list.splice(list.indexOf(w), 1);
        else if (b.do === 'desktop') list.forEach(x => { x.min = true; x.active = false; });
        else if (b.do === 'size') { size = { x: +b.x, y: +b.y, w: +b.w, h: +b.h }; tell('size', size); return { ok: true }; }
        else if (b.do === 'frame') return { ok: true };
        else if (b.do === 'quiet') tell('quiet', { on: !!b.on, hide: !!b.hide });
        else tell('did', { what: b.key || b.do });
        windows = { event: 'windows', list }; tell('windows', windows);
        return { ok: true };
      }
      if (b.do === 'open') {
        const a = (await all())[+b.i];
        if (!a || (b.name && a.name !== b.name)) throw new Error('gone');
        const r = await ask({ op: 'launch', target: a.target });
        if (r.error) throw new Error(r.error);
      } else if (['focus', 'minimize', 'close'].includes(b.do)) send({ op: b.do, h: Number(b.h) });
      else if (b.do === 'key') send({ op: 'key', key: String(b.key) });
      else if (b.do === 'music') { if (/^(play|next|prev|pick (liner|spotify))$/.test(b.cmd)) player?.stdin.write(b.cmd + '\n'); }
      else if (b.do === 'power') {
        const how = { restart: '/r', off: '/s' }[b.how]; if (!how) throw new Error('unknown');
        say('power: ' + b.how); spawn('shutdown.exe', [how, '/t', '0'], { windowsHide: true, stdio: 'ignore' }).on('error', e => say('power:', e.message));
      } else if (b.do === 'drag') send({ op: 'drag', grip: Math.min(4000, Math.max(0, +b.grip || 0)) });
      else if (b.do === 'size') send({ op: 'size', area: [b.x, b.y, b.w, b.h].map(v => Math.round(Math.max(0, Math.min(9000, +v || 0)))) });
      else if (b.do === 'lost') say('dock: its buttons were out of place ' + JSON.stringify(b.at).slice(0, 200));
      else if (b.do === 'frame') send({ op: 'frame', page: b.page === 'bar' ? 'bar' : 'desk', side: Math.min(40, Math.max(0, +b.side || 0)), top: Math.min(120, Math.max(0, +b.top || 0)) });
      else if (['desktop', 'lock', 'toggle'].includes(b.do)) send({ op: b.do });
      else if (b.do === 'week') tell('week', {});
      else if (b.do === 'quiet') tell('quiet', { on: !!b.on, hide: !!b.hide });
      else if (b.do === 'changed') tell('changed', {});
      else if (b.do === 'quit') quit();
      else throw new Error('unknown');
      return { ok: true };
    },
  };
}
