// Everything Claude worked on in the last two days, for the task world, and each one's story.
// It only reads Claude Code's own chat files on this PC. Nothing leaves this computer.
import { createReadStream } from 'node:fs';
import { open, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';

const ROOT = join(homedir(), '.claude', 'projects'), DAYS = 2, CREW = /^You are ([A-Z][a-z]+), one of Sid's desktop helpers/;
const clean = t => String(t || '').replace(/<(system-reminder|command-[\w-]+|local-command-[\w-]+|pasted_content[^>]*)>[\s\S]*?<\/\1>/g, ' ').replace(/<\/?[\w-]+(\s[^>]*)?\/?>/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const said = c => typeof c === 'string' ? [c] : Array.isArray(c) ? c.filter(x => x?.type === 'text').map(x => x.text) : [];
const place = f => { const p = String(f || '').split(/[\\/]/).filter(Boolean); return p.at(-1) || ''; };
// Where it happened, in plain words
const where = (cwd, dir) => /scratch-workspaces/i.test(cwd || dir) ? 'No folder' : place(cwd) || dir.replace(/^C--Users-[^-]+-?/, '').replace(/-/g, ' ') || 'Home';

async function ends(file, size) {
  const f = await open(file); try {
    const head = Buffer.alloc(Math.min(size, 300000)), tail = Buffer.alloc(Math.min(size, 3000000));
    await f.read(head, 0, head.length, 0); await f.read(tail, 0, tail.length, Math.max(0, size - tail.length));
    let title = '', cwd = '', last = '', crew = '', model = '', name = '';
    for (const l of head.toString('utf8').split('\n')) { let j; try { j = JSON.parse(l); } catch { continue; } cwd ||= j.cwd || '';
      if (!title && j.type === 'user' && !j.isMeta && !j.isSidechain) title = said(j.message?.content).map(clean).find(x => x && !x.startsWith('[Request')) || ''; if (title && cwd) break; }
    for (const l of tail.toString('utf8').split('\n').reverse()) { if (name && last) break; if (!l.includes('"type":"assistant"') && !l.includes('-title"')) continue; let j; try { j = JSON.parse(l); } catch { continue; }
      // The name the chat has in the app, if it has one
      if (!name && j.type === 'custom-title') name = j.customTitle || ''; if (!name && j.type === 'ai-title') name = j.aiTitle || j.title || '';
      if (!last && j.type === 'assistant' && !j.isSidechain) { const t = said(j.message?.content).map(clean).filter(Boolean).join(' '); if (t) { last = t; model = j.message?.model || ''; } } }
    const m = CREW.exec(title); if (m) { crew = m[1]; title = (title.split(/\n\s*The job:\s*/)[1] || title).trim(); }
    if (name && !crew) title = name; return { title: title.replace(/\s+/g, ' ').slice(0, 160), cwd, last: last.replace(/\s+/g, ' ').slice(0, 260), crew, model };
  } finally { await f.close(); }
}
const seen = new Map();
export async function tasks(extra = []) {
  const since = Date.now() - DAYS * 864e5, all = [];
  for (const d of await readdir(ROOT).catch(() => [])) for (const f of await readdir(join(ROOT, d)).catch(() => [])) {
    if (!/^[0-9a-f-]{36}\.jsonl$/.test(f)) continue; const p = join(ROOT, d, f), s = await stat(p).catch(() => null);
    if (s && s.mtimeMs > since && s.size > 2000) all.push({ id: f.slice(0, 36), p, d, at: s.mtimeMs, size: s.size });
  }
  const out = [];
  for (const c of all.sort((a, b) => b.at - a.at).slice(0, 60)) {
    const k = c.id + c.size; if (!seen.has(k)) seen.set(k, await ends(c.p, c.size).catch(() => null)); const e = seen.get(k);
    // Quick checks that only say one word are left out
    if (!e?.title || !e.last || /^(reply with exactly|say hi|respond with)/i.test(e.title)) continue;
    out.push({ id: c.id, at: c.at, title: e.title, last: e.last, who: e.crew || 'Claude', where: e.crew ? 'Desktop crew' : where(e.cwd, c.d) });
  }
  return [...extra, ...out].sort((a, b) => b.at - a.at).slice(0, 40);
}

// The story of one task: what was asked, what Claude said, which files changed. Tool chatter is left out.
const stories = new Map();
export async function story(id) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('gone'); let p;
  for (const d of await readdir(ROOT).catch(() => [])) { const f = join(ROOT, d, id + '.jsonl'); if (await stat(f).catch(() => null)) { p = f; break; } }
  if (!p) throw new Error('gone'); const s = await stat(p), k = p + s.size; if (stories.has(k)) return stories.get(k);
  const items = []; let files = [], ran = 0;
  const flush = () => { if (files.length || ran) items.push({ who: 'did', text: [files.length ? 'Changed ' + [...new Set(files)].slice(0, 8).join(', ') + (new Set(files).size > 8 ? ` and ${new Set(files).size - 8} more` : '') : '', ran ? `ran ${ran} command${ran > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ').replace(/^r/, m => files.length ? m : 'R') }); files = []; ran = 0; };
  const lines = createInterface({ input: createReadStream(p, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const l of lines) {
    if (l.length > 2e6 || !(l.includes('"type":"user"') || l.includes('"type":"assistant"'))) continue; let j; try { j = JSON.parse(l); } catch { continue; } if (j.isSidechain || j.isMeta) continue;
    const c = j.message?.content;
    if (j.type === 'user') { const t = said(c).map(clean).filter(x => x && !x.startsWith('[Request interrupted')).join('\n'); if (t) { flush(); items.push({ who: 'you', text: (CREW.test(t) ? t.split(/\n\s*The job:\s*/)[1] || t : t).slice(0, 5000), at: j.timestamp }); } }
    else if (Array.isArray(c)) for (const x of c) {
      if (x.type === 'text' && clean(x.text)) { flush(); const last = items.at(-1); if (last?.who === 'claude') last.text = (last.text + '\n\n' + clean(x.text)).slice(0, 9000); else items.push({ who: 'claude', text: clean(x.text).slice(0, 9000), at: j.timestamp }); }
      if (x.type === 'tool_use') { const f = x.input?.file_path || x.input?.notebook_path; if (f && /^(Write|Edit|MultiEdit|NotebookEdit)$/.test(x.name)) files.push(basename(f)); else if (/^(Bash|PowerShell)$/.test(x.name)) ran++; }
    }
  }
  flush();
  // Very long chats keep their start and their latest part
  const keep = items.length > 260 ? [...items.slice(0, 20), { who: 'did', text: `${items.length - 240} earlier steps are left out here` }, ...items.slice(-220)] : items;
  const r = { items: keep }; stories.clear(); stories.set(k, r); return r;
}
