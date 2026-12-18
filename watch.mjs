// The window a critter works in. Web searches and pages really open there, and files are typed out as they are written.
// It is a separate private Edge window: none of Sid's sign-ins, nothing saved, no downloads. It only ever shows things.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, rm, stat } from 'node:fs/promises';
import { basename } from 'node:path';

export const ROOMS = [[560, 370, 900, 540], [20, 70, 860, 480]];   // real pixels, one for each of the two jobs that can run
const EDGE = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].map(p => `${p}\\Microsoft\\Edge\\Application\\msedge.exe`).find(existsSync);
const PAGE = new URL('./work.html', import.meta.url).href, nap = t => new Promise(r => setTimeout(r, t));
const taken = [null, null];
export const freeRoom = () => taken.findIndex(t => !t);
export function book(n, who) { taken[n] = who; return ROOMS[n]; }
export function unbook(who) { const n = taken.indexOf(who); if (n >= 0) taken[n] = null; }

// Only ordinary public web pages. Nothing on this PC or the home network.
export function safe(u) {
  let x; try { x = new URL(u); } catch { return ''; } const h = x.hostname.toLowerCase();
  if (!/^https?:$/.test(x.protocol) || x.username || x.password || (x.port && !['80', '443'].includes(x.port))) return '';
  if (!h.includes('.') || /^[\d.]+$|^\[|\.(localhost|local|lan|home|internal|test|arpa)$/.test(h)) return ''; return x.href;
}

export function openWork({ name, text, room, onOpen, onShut }) {
  const dir = `${process.env.TEMP}\\crew-work-${process.pid}-${Date.now()}`, wait = new Map(), todo = []; let id = 0, buf = '', dead = false, sid = '', win = 0, on = '', busy = false;
  onOpen?.();
  const p = spawn(EDGE, [`--app=${PAGE}`, `--user-data-dir=${dir}`, '--inprivate', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-background-mode', '--mute-audio', '--disable-notifications', '--hide-crash-restore-bubble', '--renderer-process-limit=2',
    '--disable-features=msEdgeSidebarV2,msUndersideButton,Translate,msImplicitSignin', '--window-size=700,430'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const over = () => { if (dead) return; dead = true; for (const f of wait.values()) f({ error: { message: 'shut' } }); wait.clear(); onShut?.(); setTimeout(() => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 800 }).catch(() => {}), 1500); };
  p.on('error', over); p.on('close', over); p.stdio[3].on('error', () => {}); p.stdio[4].on('error', () => {});
  p.stdio[4].setEncoding('utf8').on('data', d => { buf += d; let i; while ((i = buf.indexOf('\0')) >= 0) { let m; try { m = JSON.parse(buf.slice(0, i)); } catch {} buf = buf.slice(i + 1); if (!m) continue;
    if (m.method === 'Target.targetDestroyed' && m.params.targetId === win) { send('Browser.close').catch(() => {}); over(); }
    // Pop-ups are closed right away
    if (m.method === 'Target.targetCreated' && win && m.params.targetInfo.type === 'page' && m.params.targetInfo.targetId !== win) send('Target.closeTarget', { targetId: m.params.targetInfo.targetId }).catch(() => {});
    const f = wait.get(m.id); wait.delete(m.id); f?.(m); } });
  const send = (method, params = {}, sessionId) => new Promise((ok, bad) => { if (dead) return bad(new Error('shut')); const n = ++id; wait.set(n, m => m.error ? bad(new Error(m.error.message)) : ok(m.result)); setTimeout(() => { if (wait.delete(n)) bad(new Error('slow')); }, 9000); p.stdio[3].write(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0'); });
  const run = e => send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }, sid).then(r => r.result?.value);
  const go = async u => { if (on === u) return; await send('Page.navigate', { url: u }, sid); on = u; };
  // Anything shown on the paper page goes in as plain words, never as code
  const paper = async o => { if (on !== PAGE) { await go(PAGE); for (let i = 0; i < 30 && !(await run('typeof show==="function"').catch(() => 0)); i++) await nap(100); } await run(`show(${JSON.stringify({ name, job: text, ...o })})`); };
  const ready = (async () => {
    let t; for (let i = 0; i < 60 && !t; i++) { await nap(150); t = (await send('Target.getTargets').catch(() => null))?.targetInfos.find(x => x.type === 'page'); if (dead) return; }
    if (!t) throw new Error('no page'); win = t.targetId; sid = (await send('Target.attachToTarget', { targetId: win, flatten: true })).sessionId; await send('Target.setDiscoverTargets', { discover: true });
    await send('Browser.setDownloadBehavior', { behavior: 'deny', browserContextId: t.browserContextId }).catch(() => send('Browser.setDownloadBehavior', { behavior: 'deny' }));
    await send('Page.enable', {}, sid); on = PAGE; for (let i = 0; i < 30 && !(await run('typeof show==="function"').catch(() => 0)); i++) await nap(100);
    const k = (await run('devicePixelRatio')) || 1, { windowId } = await send('Browser.getWindowForTarget', { targetId: win }), [left, top, width, height] = room.map(v => Math.round(v / k));
    await send('Browser.setWindowBounds', { windowId, bounds: { left, top, width, height } }); await paper({ kind: 'start' });
  })().catch(() => { try { p.kill(); } catch {} over(); });
  // Each thing stays up long enough to see. If they get far ahead, older ones are skipped.
  async function next() {
    if (busy) return; busy = true; await ready;
    while (todo.length && !dead) { while (todo.length > 4) todo.splice(todo.findIndex(x => x.kind !== 'write') < 0 ? 0 : todo.findIndex(x => x.kind !== 'write'), 1); const l = todo.shift();
      try {
        const u = l.kind === 'web' ? (l.url ? safe(l.url) : l.text ? 'https://www.bing.com/search?q=' + encodeURIComponent(l.text.slice(0, 300)) : '') : '';
        if (u) { await go(u); await nap(1800); await send('Input.synthesizeScrollGesture', { x: 300, y: 250, yDistance: -700, speed: 420, gestureSourceType: 'mouse' }, sid).catch(() => {}); await nap(900); }
        else if (l.kind === 'site') { await go(l.url); await nap(2500); }
        else { await paper(l); await nap(l.kind === 'read' ? 1500 : l.kind === 'answer' ? 500 : Math.min(7000, 1600 + (l.text || '').length * 3)); }
      } catch {}
    } busy = false;
  }
  return { show(l) { if (dead || !l) return; todo.push(l); next(); }, shut() { if (dead) return; send('Browser.close').catch(() => {}); setTimeout(() => { if (!dead) try { p.kill(); } catch {} }, 2500); }, get open() { return !dead; } };
}
// The start of a file, so you can see what is being read
export async function peek(f) { try { const s = await stat(f); if (!s.isFile() || s.size > 2e6 || /^\.env|\.(pem|key|pfx|kdbx)$|credential|secret|password/i.test(basename(f))) return ''; const t = (await readFile(f)).subarray(0, 4000); return t.includes(0) ? '' : t.toString('utf8').slice(0, 2500); } catch { return ''; } }
