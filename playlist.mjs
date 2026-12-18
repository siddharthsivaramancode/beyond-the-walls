// Reads the songs of a public playlist from its link. No sign-in: private playlists can't be read.
const page = async url => {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0', 'accept-language': 'en' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('private'); return r.text();
};
// Which playlist a pasted link means. Only these two kinds are ever fetched.
export function parse(link) {
  const t = String(link ?? '').trim();
  let m = t.match(/(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?playlist\/|^spotify:playlist:)([A-Za-z0-9]{22})/);
  if (m) return { player: 'spotify', id: m[1] };
  m = t.match(/^https?:\/\/(?:www\.|music\.|m\.)?youtube\.com\/[^\s]*[?&]list=([A-Za-z0-9_-]{12,64})/) || t.match(/^https?:\/\/youtu\.be\/[^\s]*[?&]list=([A-Za-z0-9_-]{12,64})/);
  return m ? { player: 'liner', id: m[1] } : null;
}
export async function playlist(link) {
  const p = parse(link); if (!p) throw new Error('badlink');
  let name = '', tracks = [];
  if (p.player === 'spotify') {
    const j = (await page(`https://open.spotify.com/embed/playlist/${p.id}`)).match(/__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
    const e = j && JSON.parse(j[1]).props?.pageProps?.state?.data?.entity; if (!e) throw new Error('private');
    name = e.name; tracks = (e.trackList || []).map(t => ({ id: String(t.uri).split(':').pop(), title: t.title, by: String(t.subtitle || '').replace(/ /g, ' ') }));
  } else {
    const j = (await page(`https://www.youtube.com/playlist?list=${p.id}`)).match(/ytInitialData\s*=\s*(\{.*?\});<\/script>/s); if (!j) throw new Error('private');
    const d = JSON.parse(j[1]); name = d.metadata?.playlistMetadataRenderer?.title || 'Playlist';
    const walk = o => { if (!o || typeof o !== 'object') return;
      const v = o.lockupViewModel, r = o.playlistVideoRenderer;
      if (v?.contentId) { const m = v.metadata?.lockupMetadataViewModel; tracks.push({ id: v.contentId, title: m?.title?.content, by: m?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content || '' }); return; }
      if (r?.videoId) { tracks.push({ id: r.videoId, title: r.title?.runs?.[0]?.text, by: r.shortBylineText?.runs?.[0]?.text || '' }); return; }
      for (const x of Array.isArray(o) ? o : Object.values(o)) walk(x); };
    walk(d.contents); tracks = tracks.filter(t => /^[A-Za-z0-9_-]{11}$/.test(t.id));
  }
  tracks = tracks.filter(t => t.title).slice(0, 200).map(t => ({ ...t, title: String(t.title).slice(0, 160), by: t.by.slice(0, 120) }));
  if (!tracks.length) throw new Error('private');
  return { ...p, name: String(name).slice(0, 120), tracks };
}
// The link that plays a song or opens the playlist in its own app
export function appLink({ player, id, track }) {
  if (player === 'spotify') { if (/^[A-Za-z0-9]{22}$/.test(track || id)) return track ? `spotify:track:${track}` : `spotify:playlist:${id}`; }
  else if (player === 'liner') { if (track ? /^[A-Za-z0-9_-]{11}$/.test(track) : /^[A-Za-z0-9_-]{12,64}$/.test(id)) return track ? `liner://track?id=${track}` : `liner://playlist?id=${id}`; }
  throw new Error('badlink');
}
