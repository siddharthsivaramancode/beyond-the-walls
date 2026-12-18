// The reports the figures in the task world hold, and what the tree grows from: your GitHub repos.
// GitHub is asked at most once an hour, for public information only. Everything else is read on this PC.
import { execFile } from 'node:child_process';
import { readFile, readdir, stat, writeFile, statfs } from 'node:fs/promises';
import { freemem, homedir, totalmem } from 'node:os';
import { join } from 'node:path';

const OWNER = 'siddharthsivaramancode', CACHE = new URL('./repos-cache.json', import.meta.url), SHARED = join(homedir(), 'Website business');
const git = (dir, ...a) => new Promise(ok => execFile('git', ['-C', dir, ...a], { windowsHide: true, timeout: 8000 }, (e, out) => ok(e ? '' : String(out).trim())));
const days = t => Math.floor((Date.now() - new Date(t)) / 864e5), when = t => { const d = days(t); return d < 1 ? 'today' : d < 2 ? 'yesterday' : `${d} days ago`; };
const plural = (n, w, ws = w + 's') => `${n} ${n === 1 ? w : ws}`;

// ---- GitHub: every public repo, how many commits it has, and how many in the last two weeks
async function hub() {
  let c = {}; try { c = JSON.parse(await readFile(CACHE, 'utf8')); } catch {}
  if (c.at && Date.now() - c.at < 36e5) return c;
  const get = async u => { const r = await fetch('https://api.github.com' + u, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'beyond-the-walls-desktop' }, signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error(r.status); return r; };
  try {
    const list = (await (await get(`/users/${OWNER}/repos?per_page=100&sort=pushed`)).json()).filter(r => !r.fork), since = new Date(Date.now() - 14 * 864e5).toISOString(), repos = [];
    for (const r of list.slice(0, 16)) {
      let commits = 0, recent = 0;
      // The last page number in the Link header is the commit count when each page holds one
      try { const x = await get(`/repos/${OWNER}/${r.name}/commits?per_page=1`), m = /[?&]page=(\d+)>; rel="last"/.exec(x.headers.get('link') || ''); commits = m ? +m[1] : (await x.json()).length; } catch {}
      try { recent = (await (await get(`/repos/${OWNER}/${r.name}/commits?per_page=100&since=${since}`)).json()).length; } catch {}
      repos.push({ name: r.name, url: r.html_url, site: r.homepage || '', language: r.language || '', pushed: r.pushed_at, created: r.created_at, issues: r.open_issues_count, commits, recent });
    }
    // Last time's numbers stay, so the tree can show what grew
    const before = Object.fromEntries((c.repos || []).map(r => [r.name, r.commits]));
    c = { at: Date.now(), repos, before: Object.keys(before).length ? before : c.before || {} }; await writeFile(CACHE, JSON.stringify(c)).catch(() => {});
  } catch { if (!c.repos) c = { at: 0, repos: [], before: {}, offline: true }; }
  return c;
}
// ---- the copies on this PC
const PLACES = [homedir(), 'C:\\QUEST-Learn', join(homedir(), 'Projects'), 'C:\\'];
async function local() {
  const out = {};
  // Every folder is checked at the same time
  const dirs = (await Promise.all(PLACES.map(async base => (await readdir(base, { withFileTypes: true }).catch(() => [])).filter(d => d.isDirectory() && !/^(\$|Windows|Program|AppData|node_modules|\.)/i.test(d.name)).map(d => join(base, d.name))))).flat();
  await Promise.all(dirs.map(async dir => { if (!(await stat(join(dir, '.git')).catch(() => null))) return; const m = /github\.com[/:][^/]+\/([^/.]+)/i.exec(await git(dir, 'remote', 'get-url', 'origin')); if (m) await add(out, m[1], dir); }));
  // Copies that came from someone else's GitHub, or have no GitHub at all, are matched by name
  for (const [repo, dir] of Object.entries(ALSO)) if (!out[repo] && (await stat(join(dir, '.git')).catch(() => null))) await add(out, repo, dir);
  return out;
}
async function add(out, name, dir) {
  const [st, lr0, mh, branch, last] = await Promise.all([git(dir, 'status', '--porcelain', '--untracked-files=normal'), git(dir, 'rev-list', '--left-right', '--count', '@{u}...HEAD'), stat(join(dir, '.git', 'MERGE_HEAD')).catch(() => null), git(dir, 'branch', '--show-current'), git(dir, 'log', '-1', '--format=%s|%cr')]);
  const changed = st.split('\n').filter(Boolean), lr = lr0.split(/\s+/);
  (out[name.toLowerCase()] ??= []).push({ dir, branch, changed: changed.length, behind: +lr[0] || 0, ahead: +lr[1] || 0, merging: !!mh, last });
}
// What the website work is still waiting for, from the shared notes and the UX report
async function missing() {
  const lines = []; for (const f of ['scroll-ux-report.md', 'Shared notes.md']) { const t = await readFile(join(SHARED, f), 'utf8').catch(() => '');
    const part = /(?:^|\n)##\s*(Missing info[^\n]*|Asks[^\n]*)\n([\s\S]*?)(?=\n## |(?![\s\S]))/gi; let m; while ((m = part.exec(t))) for (const l of m[2].split('\n')) { const x = l.replace(/^\s*[-*]\s*/, '').trim(); if (x && !/^\(.*\)$/.test(x)) lines.push(x.replace(/\*\*/g, '')); } }
  return [...new Set(lines)].slice(0, 12);
}
const ALSO = { 'quest-learn-beta-v1': 'C:\\QUEST-Learn\\quest-learn' };
const nice = n => n.replace(/-s-/g, "'s ").replace(/-s$/, "'s").replace(/[-_]/g, ' ').replace(/\b(ml|ui|hq|yhm|deca|bltdm|ai)\b/gi, w => w.toUpperCase()).replace(/^./, c => c.toUpperCase());
const SITE_OF = { 'yhm-boba': /boba/i, 'jenny-s-nails': /jenny/i, 'mensi-s-dairy-bar': /mensi/i, 'quest-learn-beta-v1': /quest/i };

export async function reports({ board, tasks, hogs, servers, days: cal }) {
  const [h, here, need] = await Promise.all([hub(), local(), missing()]), out = [];
  // One for each repo, standing under its branch
  for (const r of h.repos) {
    const copies = here[r.name.toLowerCase()] || [], todo = [], key = r.name.toLowerCase();
    for (const c of copies) { const f = c.dir.split('\\').pop();
      if (c.merging) todo.push(`${f} is in the middle of a merge. Finish or cancel it before anything else.`);
      if (c.changed) todo.push(`${f} has ${plural(c.changed, 'unsaved change')} (not committed).`);
      if (c.ahead) todo.push(`${f} has ${plural(c.ahead, 'commit')} that aren't on GitHub yet.`);
      if (c.behind) todo.push(`${f} is ${plural(c.behind, 'commit')} behind GitHub. Pull before you work.`); }
    const info = SITE_OF[key] ? need.filter(l => SITE_OF[key].test(l)) : []; info.forEach(l => todo.push(l));
    if (!copies.length) todo.push('Not on this PC. Clone it if you want to work on it.');
    out.push({ id: 'repo:' + r.name, kind: 'repo', repo: r.name, title: nice(r.name), urgent: todo.length && copies.some(c => c.merging || c.changed || c.ahead) ? 2 : todo.length ? 1 : 0,
      summary: todo[0] || `All saved and pushed. Last pushed ${when(r.pushed)}.`,
      sections: [
        { head: 'Needs you', lines: todo.length ? todo.map(text => ({ text })) : [{ text: 'Nothing. Everything here is saved and on GitHub.' }] },
        { head: 'On GitHub', lines: [{ text: `${plural(r.commits, 'commit')}, ${r.recent} in the last 2 weeks` }, { text: `Last pushed ${when(r.pushed)}${r.language ? `, mostly ${r.language}` : ''}` }, ...(r.issues ? [{ text: plural(r.issues, 'open issue') }] : []), { text: 'Open on GitHub', link: r.url }, ...(r.site ? [{ text: 'Open the live site', link: r.site }] : [])] },
        ...copies.map(c => ({ head: 'On this PC: ' + c.dir, lines: [{ text: `Branch ${c.branch || '(none)'}` }, ...(c.last ? [{ text: `Last commit: ${c.last.split('|')[0]} (${c.last.split('|')[1]})` }] : [])] })) ] });
  }
  // Calls
  const leads = board?.leads || [], today = board?.today || new Date().toISOString().slice(0, 10), due = leads.filter(l => l.due && l.due <= today), fresh = leads.filter(l => !l.called && /^(ready|lead)$/.test(l.state));
  out.push({ id: 'calls', kind: 'topic', title: 'Calls to make', urgent: due.length ? 2 : fresh.length ? 1 : 0,
    summary: due.length ? `${plural(due.length, 'callback')} due today.` : fresh.length ? `${plural(fresh.length, 'business', 'businesses')} ready to call.` : 'Nobody waiting on a call.',
    sections: [...(due.length ? [{ head: 'Call back today', lines: due.map(l => ({ text: `${l.name}, ${l.phone}${l.duetime ? ' at ' + l.duetime : ''}${l.note ? '. ' + l.note : ''}` })) }] : []),
      { head: 'Ready to call', lines: fresh.slice(0, 10).map(l => ({ text: `${l.name}, ${l.phone}${l.best ? ', best ' + l.best : ''}` })).concat(fresh.length > 10 ? [{ text: `and ${fresh.length - 10} more on the sales board` }] : []) }] });
  // Sites waiting on information
  out.push({ id: 'info', kind: 'topic', title: 'Sites waiting on you', urgent: need.length ? 1 : 0, summary: need.length ? `${plural(need.length, 'thing')} only you can answer.` : 'Nothing missing.', sections: [{ head: 'Ask the owners, or decide', lines: need.length ? need.map(text => ({ text })) : [{ text: 'Nothing right now.' }] }] });
  // Today
  const d = new Date(), k = n => { const x = new Date(d); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); }, open = n => (cal?.[k(n)] || []).filter(i => !i.done && i.s && i.s.length > 3);
  const t = m => m == null ? '' : `${(m / 60 | 0) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m >= 720 ? 'PM' : 'AM'}, `;
  out.push({ id: 'day', kind: 'topic', title: 'Your day', urgent: open(0).length ? 1 : 0, summary: open(0).length ? `${plural(open(0).length, 'thing')} left today.` : 'Nothing left on today.',
    sections: [{ head: 'Today', lines: open(0).length ? open(0).map(i => ({ text: t(i.t) + i.s })) : [{ text: 'Clear.' }] }, { head: 'Tomorrow', lines: open(1).length ? open(1).map(i => ({ text: t(i.t) + i.s })) : [{ text: 'Clear.' }] }] });
  // What Claude did
  out.push({ id: 'work', kind: 'topic', title: "Claude's last 2 days", urgent: 0, summary: `${plural(tasks.length, 'task')} done. Click one to read it.`,
    sections: [{ head: 'Newest first', lines: tasks.map(x => ({ text: `${x.title}  (${x.who === 'Claude' ? x.where : x.who}, ${when(x.at)})`, story: x.story ? undefined : x.id, said: x.story })) }] });
  // This PC
  let disk = ''; try { const s = await statfs('C:\\'); disk = `${(s.bavail * s.bsize / 1e9).toFixed(0)} GB free on C:`; } catch {}
  const free = freemem() / 1e9, low = free < 1.5;
  out.push({ id: 'pc', kind: 'topic', title: 'This PC', urgent: low ? 1 : 0, summary: `${free.toFixed(1)} GB of ${(totalmem() / 1e9).toFixed(0)} GB memory free.`,
    sections: [{ head: 'Right now', lines: [{ text: `${free.toFixed(1)} GB memory free${low ? '. Close something you are not using.' : ''}` }, ...(disk ? [{ text: disk }] : []), ...(hogs || []).map(x => ({ text: `${x.name} uses ${x.gb} GB` }))] },
      { head: 'Servers running', lines: servers?.length ? servers.map(s => ({ text: `${s.name} on port ${s.port}`, link: `http://localhost:${s.port}` })) : [{ text: 'None.' }] }] });
  return { reports: out, repos: h.repos.map(r => ({ name: r.name, commits: r.commits, recent: r.recent, pushed: r.pushed, created: r.created, before: h.before?.[r.name] ?? null })), offline: !!h.offline };
}
