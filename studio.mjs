// Reads the websites in your studio and your call sheet, so the sales board always has them. It only reads: nothing in the studio is changed.
import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import vm from 'node:vm';
const HOME = process.env.STUDIO_HOME || homedir(), ROOMS = ['studio-world-combined', 'studio-world', 'studio-world-sai'].map(d => `${HOME}\\${d}\\web\\src\\exhibits.js`), SHEET = `${HOME}\\studio-world\\call-sheet.html`;
const plain = s => s.replace(/<[^>]+>/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const when = f => stat(f).then(s => s.mtimeMs, () => 0);
let seen = '', kept = null;

export async function studioSites() {
  const times = await Promise.all([...ROOMS, SHEET].map(when)), key = times.join(); if (key === seen) return kept;
  let rooms = [];
  for (const f of ROOMS) try { const box = {}; vm.runInNewContext((await readFile(f, 'utf8')).replace(/^export const (\w+)/gm, 'var $1'), box, { timeout: 500 }); const r = JSON.parse(JSON.stringify(box.EXHIBITS || [])); if (r.length > rooms.length) rooms = r; } catch {}
  const html = await readFile(SHEET, 'utf8').catch(() => ''), calls = []; let area = '', best = '';
  for (const [part] of html.matchAll(/<h2[^>]*>[\s\S]*?<\/h2>|<p class="when">[\s\S]*?<\/p>|<article[\s\S]*?<\/article>/g)) {
    if (part.startsWith('<h2')) { area = plain(part).split(':')[0]; best = ''; continue; }
    if (part.startsWith('<p')) { best = plain(part).replace(/^Best time:\s*/i, ''); continue; }
    const g = r => plain(part.match(r)?.[1] || ''), address = g(/<\/a>\s*<p>([\s\S]*?)<\/p>/), bits = address.replace(/\([^)]*\)/g, '').split(',').map(s => s.trim()), single = !/,| and /.test(area);
    const town = single ? area : /^[A-Z]{2}$/.test(bits.at(-1)) ? bits.slice(-2).join(', ') : bits.at(-1);
    calls.push({ name: g(/<h3>([\s\S]*?)<\/h3>/), phone: g(/class="tel"[^>]*>([\s\S]*?)<\/a>/), address, town, area, best, live: (part.match(/href="(https:[^"]+)"/) || [])[1] || '',
      show: g(/<b>Show them:<\/b>([\s\S]*?)<\/p>/), tip: [...(part.match(/class="show">([\s\S]*?)<\/div>/)?.[1] || '').matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map(m => m[1]).filter(p => !/<b>Show|<a |<button/.test(p)).map(plain).join(' ') });
  }
  const same = (a, b) => a.replace(/\/+$/, '') === (b || '').replace(/\/+$/, ''), own = [];
  for (const r of rooms) { const c = calls.find(c => same(c.live, r.preview)), kind = r.kind.replace(/ website$/, ''); if (c) { c.kind = kind; continue; }
    // Apps, games and made-up shops are your own work, not somebody to call
    if (/\b(app|game|concept|program)\b/i.test(r.kind)) own.push(r.title); else calls.push({ name: r.title, phone: '', address: '', town: '', area: 'No number yet', best: '', live: r.preview, show: r.pops || '', tip: '', kind }); }
  seen = key; return kept = { rooms: rooms.length, calls, own, stamp: key };
}
