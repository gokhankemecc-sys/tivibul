// Diziler bölümü: GitHub deposundaki dizi-listesi/diziler.json okunur (yeni dizi/bölüm için uygulama güncellemesi gerekmez).
// Bölümler yalnızca hak sahibinin resmî YouTube kanalından, YouTube'un gömülü oynatıcısıyla açılır.
// Not: iptv-app/src/series.js aynı kuralları kullanır.
import { getText } from './net.js';
import { idbGet, idbSet, load, save } from './store.js';

const REPO = 'gokhankemecc-sys/tivibul';
const SERIES_URLS = [
  `https://raw.githubusercontent.com/${REPO}/main/dizi-listesi/diziler.json`,
  `https://cdn.jsdelivr.net/gh/${REPO}@main/dizi-listesi/diziler.json`
];
const REFRESH_MS = 6 * 3600e3;
const CACHE_KEY = 'list:diziler'; // "Kanal önbelleğini temizle" bunu da siler

export const CATEGORIES = [
  { code: 'dizi:turkce', name: 'Türkçe diziler', short: 'Türkçe', icon: '📺' },
  { code: 'dizi:altyazi', name: 'Altyazılı diziler', short: 'Altyazılı', icon: '💬' }
];
// "dizi:" dizi listesi, "bolum:<dizi>" bir dizinin bölümleri
export const isSeriesCode = code => /^(dizi|bolum):/.test(String(code));
export const isEpisodesCode = code => String(code).startsWith('bolum:');

const LANG = { yerli: 'Yerli dizi', dublaj: 'Türkçe dublaj', altyazi: 'Türkçe altyazılı' };
const thumb = yt => `https://i.ytimg.com/vi/${yt}/mqdefault.jpg`;

// Metni uygulamanın liste biçimine çevirir: her dizi bir satır, bölümleri içinde; bozuk kayıtlar atlanır
export function parseSeries(text) {
  const out = [];
  const seen = new Set();
  for (const s of JSON.parse(text).diziler || []) {
    if (!s || !/^[\w-]{1,60}$/.test(s.id || '') || !s.ad || !LANG[s.dil] || seen.has(s.id)) continue;
    const eps = [];
    const used = new Set();
    for (const b of Array.isArray(s.bolumler) ? s.bolumler : []) {
      if (!b || !/^[\w-]{11}$/.test(b.yt || '') || used.has(b.yt)) continue;
      used.add(b.yt);
      const label = b.ad || [b.sezon && `${b.sezon}. Sezon`, b.no && `${b.no}. Bölüm`].filter(Boolean).join(' ') || `Bölüm ${eps.length + 1}`;
      eps.push({
        id: 'bolum:' + b.yt, episode: true, series: s.ad, name: label, season: b.sezon || 0,
        info: [b.dk && b.dk + ' dk', s.ad].filter(Boolean).join(' · '),
        logo: thumb(b.yt), streams: [{ url: 'https://www.youtube.com/watch?v=' + b.yt }]
      });
    }
    if (!eps.length) continue;
    seen.add(s.id);
    const genres = Array.isArray(s.tur) && s.tur.length ? s.tur.map(String) : ['Diğer'];
    out.push({
      id: 'dizi:' + s.id, slug: s.id, isSeries: true, name: String(s.ad), lang: s.dil, genres, group: genres[0],
      about: String(s.aciklama || ''),
      info: [`${eps.length} bölüm`, LANG[s.dil], s.kaynak].filter(Boolean).join(' · '),
      logo: eps[0].logo, episodes: eps, streams: []
    });
  }
  return out;
}

let memo = null;
// İlk çalışan kaynak kullanılır; hiçbiri çalışmazsa son kaydedilen liste gösterilir
async function loadAll(force) {
  const cached = memo || await idbGet(CACHE_KEY);
  if (!force && cached && Date.now() - cached.time < REFRESH_MS) return (memo = cached);
  for (const url of SERIES_URLS) {
    try {
      const series = parseSeries(await getText(url));
      if (!series.length) continue;
      const data = { time: Date.now(), series };
      await idbSet(CACHE_KEY, data);
      return (memo = data);
    } catch { /* sıradaki kaynağı dene */ }
  }
  return cached ? { ...cached, offline: true } : { time: Date.now(), series: [], offline: true };
}

export const hasSubtitled = async () => (await loadAll(false)).series.some(s => s.lang === 'altyazi');

// Kanal listesiyle aynı biçimde döner: "dizi:" kodunda diziler, "bolum:" kodunda bir dizinin bölümleri
export async function loadCategory(code, force = false) {
  const data = await loadAll(force);
  if (isEpisodesCode(code)) {
    const s = data.series.find(x => x.slug === code.slice(6));
    return { code, time: data.time, channels: s ? s.episodes : [], series: s || null, offline: !!data.offline };
  }
  const channels = data.series.filter(s => (s.lang === 'altyazi') === (code === 'dizi:altyazi'))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  return { code, time: data.time, channels, offline: !!data.offline };
}

// İzlenen bölümler (bu cihazda)
export const watched = () => load('watchedEps', {});
export function markWatched(ep) { const w = watched(); w[ep.id] = Date.now(); save('watchedEps', w); }
