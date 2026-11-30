// M3U / M3U8 okuyucu ve birleştirici (masaüstü sürümdeki src/m3u.js ile aynı mantık)

function attr(line, name) {
  const m = line.match(new RegExp(name + '="([^"]*)"', 'i'));
  return m ? m[1].trim() : '';
}

function cleanName(raw) {
  return raw
    .replace(/\s*\(\d{3,4}p\)/gi, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/[ⒼⓎ]/g, '')
    .replace(/\s*\((Turkiye|Türkiye|Turkey)\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function nameKey(name) {
  return String(name || '')
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g')
    .replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/\b(hd|sd|fhd|uhd|4k|tv)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function parseM3U(text, sourceUrl) {
  const out = [];
  if (!text || !/#EXTM3U/i.test(text.slice(0, 2000))) return out;
  // TiviBul listesindeki "#TIVIBUL-GIZLE:<kanal kimliği>" satırları: bu kanallar listeden kaldırılır
  const hide = [...text.matchAll(/^#TIVIBUL-GIZLE:\s*(\S+)/gm)].map(m => m[1].toLowerCase());
  if (hide.length) out.hide = hide;
  // "#TIVIBUL-ENGELLE:<metin>" satırları: adresinde bu metin geçen yayınlar kullanılmaz
  const block = [...text.matchAll(/^#TIVIBUL-ENGELLE:\s*(\S+)/gm)].map(m => m[1].toLowerCase()).filter(b => b.length > 4);
  if (block.length) out.block = block;
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF')) {
      const comma = line.lastIndexOf(',');
      const title = comma >= 0 ? line.slice(comma + 1) : '';
      cur = {
        name: cleanName(attr(line, 'tvg-name') || title) || title.trim(),
        logo: attr(line, 'tvg-logo'),
        group: attr(line, 'group-title'),
        tvgId: attr(line, 'tvg-id'),
        geo: /Ⓖ|geo-blocked/i.test(title),
        headers: {}
      };
    } else if (line.startsWith('#EXTVLCOPT') && cur) {
      const m = line.match(/http-(referrer|user-agent)=(.+)$/i);
      if (m) cur.headers[m[1].toLowerCase() === 'referrer' ? 'Referer' : 'User-Agent'] = m[2].trim();
    } else if (!line.startsWith('#') && cur) {
      if (/^https?:\/\//i.test(line)) out.push({ ...cur, url: line, source: sourceUrl });
      cur = null;
    }
  }
  return out;
}

export function mergeEntries(entries, keepOrder = false) {
  const map = new Map();
  const block = entries.block || [];
  for (const e of entries) {
    if (block.length && block.some(b => e.url.toLowerCase().includes(b))) continue;
    const key = (e.tvgId && e.tvgId.split('@')[0].toLowerCase()) || nameKey(e.name);
    const k2 = nameKey(e.name);
    let ch = map.get(key) || map.get('n:' + k2);
    if (!ch) {
      ch = { id: key || k2, tvgId: e.tvgId ? e.tvgId.split('@')[0] : '', name: e.name, logo: e.logo, group: e.group, geo: e.geo, streams: [] };
      map.set(key, ch);
      map.set('n:' + k2, ch);
    }
    if (!ch.logo && e.logo) ch.logo = e.logo;
    if (!ch.group && e.group) ch.group = e.group;
    if (!ch.tvgId && e.tvgId) ch.tvgId = e.tvgId.split('@')[0];
    if (!ch.streams.some(s => s.url === e.url)) ch.streams.push({ url: e.url, headers: e.headers });
  }
  let uniq = [...new Set(map.values())];
  if (entries.hide && entries.hide.length) {
    const hide = new Set(entries.hide);
    uniq = uniq.filter(ch => !hide.has(ch.id) && !hide.has((ch.tvgId || '').toLowerCase()));
  }
  if (!keepOrder) uniq.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  return uniq;
}
