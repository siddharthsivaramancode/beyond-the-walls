// What the coding widgets know: recent Claude Code chats, running dev servers, git status and memory use.
import { open, readdir, stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

const run = (exe, args) => new Promise(ok => execFile(exe, args, { windowsHide: true, timeout: 8000, maxBuffer: 8e6 }, (e, out) => ok(e ? null : out)));
const ROOT = join(homedir(), '.claude', 'projects');

// The first thing you typed is the chat's name. Nothing from a chat leaves this computer.
async function head(file) {
  const f = await open(file), buf = Buffer.alloc(400000);
  let folder = '', title = '';
  try {
    const { bytesRead } = await f.read(buf, 0, buf.length, 0);
    for (const line of buf.toString('utf8', 0, bytesRead).split('\n')) {
      let j; try { j = JSON.parse(line); } catch { continue; }
      folder ||= j.cwd || '';
      if (j.type === 'user' && !j.isMeta && !j.isSidechain && !title) {
        const c = j.message?.content, t = typeof c === 'string' ? [c] : Array.isArray(c) ? c.filter(x => x.type === 'text').map(x => x.text) : [];
        title = t.map(x => x.replace(/<([\w-]+)[^>]*>[\s\S]*?<\/\1>/g, ' ').replace(/\s+/g, ' ').trim()).find(x => x && !x.startsWith('<') && !x.startsWith('[Request')) || '';
      }
      if (folder && title) break;
    }
  } finally { await f.close(); }
  return { folder, title: title.slice(0, 120) };
}
const known = new Map();
export async function chats() {
  const all = [];
  for (const d of await readdir(ROOT).catch(() => [])) for (const f of await readdir(join(ROOT, d)).catch(() => [])) {
    if (!/^[0-9a-f-]{36}\.jsonl$/.test(f)) continue;
    const s = await stat(join(ROOT, d, f)).catch(() => null); if (s) all.push({ id: f.slice(0, 36), file: join(ROOT, d, f), at: s.mtimeMs });
  }
  const out = [];
  for (const c of all.sort((a, b) => b.at - a.at).slice(0, 60)) {
    if (!known.has(c.id)) { const h = await head(c.file).catch(() => null); if (!h?.title || !h.folder || /^You are [A-Z][a-z]+, one of Sid's desktop helpers/.test(h.title)) continue; known.set(c.id, h); }
    out.push({ id: c.id, at: c.at, ...known.get(c.id) }); if (out.length === 8) break;
  }
  return out;
}

let seen = { at: 0 };
async function processes() {
  if (Date.now() - seen.at < 5000) return seen.list;
  const list = new Map();
  for (const l of ((await run('tasklist.exe', ['/fo', 'csv', '/nh'])) || '').split(/\r?\n/)) {
    const m = l.match(/^"([^"]+)","(\d+)","[^"]*","[^"]*","([^"]+)"/); if (m) list.set(+m[2], { name: m[1], kb: +m[3].replace(/\D/g, '') });
  }
  seen = { at: Date.now(), list }; return list;
}
const DEV = /^(node|python[\d.]*|pythonw|bun|deno|ruby|php|java|go|dotnet|ollama|ngrok|uvicorn|nginx)\.exe$/i;
export async function servers() {
  const p = await processes(), out = new Map();
  for (const l of ((await run('netstat.exe', ['-ano', '-p', 'TCP'])) || '').split(/\r?\n/)) {
    const m = l.trim().match(/^TCP\s+\S+:(\d+)\s+\S+:0\s+\S+\s+(\d+)$/), who = m && p.get(+m[2]);
    if (who && +m[1] < 49152 && DEV.test(who.name) && +m[2] !== process.pid) out.set(+m[1], { port: +m[1], pid: +m[2], name: who.name.replace(/\.exe$/i, '') });
  }
  return [...out.values()].sort((a, b) => a.port - b.port).slice(0, 12);
}
// Only stops something that is in the list above right now.
export async function stopServer(port) {
  seen.at = 0; const s = (await servers()).find(x => x.port === port); if (!s) throw new Error('gone');
  if (await run('taskkill.exe', ['/pid', String(s.pid), '/t', '/f']) === null) throw new Error('failed');
}
const NICE = { chrome: 'Chrome', msedge: 'Edge', claude: 'Claude', 'memory compression': 'Windows', msmpeng: 'Windows Security', svchost: 'Windows' };
export async function hogs() {
  const sum = {}; for (const { name, kb } of (await processes()).values()) { const n = name.replace(/\.exe$/i, ''); sum[n] = (sum[n] || 0) + kb; }
  return Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, kb]) => ({ name: NICE[n.toLowerCase()] || n[0].toUpperCase() + n.slice(1), gb: +(kb / 1048576).toFixed(1) }));
}
export async function git(folders) {
  return Object.fromEntries(await Promise.all(folders.slice(0, 12).map(async f => {
    const out = await run('git', ['-c', 'core.fsmonitor=false', '-C', f, 'status', '--porcelain=v1', '-b']); if (out === null) return [f, null];
    const [top, ...rest] = out.trimEnd().split('\n'), n = k => +(top.match(new RegExp(k + ' (\\d+)'))?.[1] || 0);
    return [f, { branch: top.replace(/^## (No commits yet on )?/, '').split('...')[0].split(' [')[0].trim(), changed: rest.length, ahead: n('ahead'), behind: n('behind') }];
  })));
}
