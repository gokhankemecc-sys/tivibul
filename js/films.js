// Filmler bölümü: GitHub deposundaki film-listesi/filmler.json okunur (yeni film için uygulama güncellemesi gerekmez).
// Filmler yalnızca hak sahibinin resmî YouTube kanalından, YouTube'un gömülü oynatıcısıyla açılır.
// Not: iptv-app/src/films.js aynı kuralları kullanır.
import { getText } from './net.js';
import { idbGet, idbSet } from './store.js';

const REPO = 'gokhankemecc-sys/tivibul';
const FILM_URLS = [
  `https://raw.githubusercontent.com/${REPO}/main/film-listesi/filmler.json`,
  `https://cdn.jsdelivr.net/gh/${REPO}@main/film-listesi/filmler.json`
];
const REFRESH_MS = 10 * 60e3;
const CACHE_KEY = 'list:filmler2'; // "Kanal önbelleğini temizle" bunu da siler

export const CATEGORIES = [
  { code: 'film:turkce', name: 'Türkçe filmler', short: 'Türkçe', icon: '🎬' },
  { code: 'film:altyazi', name: 'Altyazılı filmler', short: 'Altyazılı', icon: '💬' }
];
export const isFilmCode = code => String(code).startsWith('film:');

const LANG = { yerli: 'Yerli film', dublaj: 'Türkçe dublaj', altyazi: 'Türkçe altyazılı' };

// Metni uygulamanın kanal biçimine çevirir; bozuk kayıtlar atlanır
export function parseFilms(text) {
  const seen = new Set();
  const out = [];
  for (const f of JSON.parse(text).filmler || []) {
    if (!f || !f.ad || !LANG[f.dil]) continue;
    // YouTube kimliği ya da (yönetim sayfasından eklenen) doğrudan https video adresi
    const yt = /^[\w-]{11}$/.test(f.yt || '') ? f.yt : '';
    const url = !yt && /^https:\/\//.test(f.url || '') ? f.url : '';
    const key = yt || url;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const genres = Array.isArray(f.tur) && f.tur.length ? f.tur.map(String) : ['Diğer'];
    out.push({
      id: 'film:' + key,
      direct: !!url,
      added: Number(f.eklendi) || 0,
      film: true,
      name: String(f.ad),
      year: Number(f.yil) || 0,
      orig: String(f.orijinal || ''),
      lang: f.dil,
      genres,
      group: genres[0],
      cc: f.altyazi === 'dosya', // ayrı Türkçe altyazı dosyası varsa oynatıcıda açılır
      info: [f.yil, f.dk && f.dk + ' dk', LANG[f.dil], f.kaynak].filter(Boolean).join(' · '),
      logo: /^https:\/\//.test(f.afis || '') ? f.afis : yt ? `https://i.ytimg.com/vi/${yt}/mqdefault.jpg` : '',
      streams: [{ url: url || 'https://www.youtube.com/watch?v=' + yt }]
    });
  }
  return out;
}

// İlk çalışan kaynak kullanılır; hiçbiri çalışmazsa son kaydedilen liste gösterilir
async function loadFilms(force) {
  const cached = await idbGet(CACHE_KEY);
  if (!force && cached && Date.now() - cached.time < REFRESH_MS) return cached;
  for (const url of FILM_URLS) {
    try {
      const films = parseFilms(await getText(url));
      if (!films.length) continue;
      const data = { time: Date.now(), films };
      await idbSet(CACHE_KEY, data);
      return data;
    } catch { /* sıradaki kaynağı dene */ }
  }
  return cached ? { ...cached, offline: true } : { time: Date.now(), films: [], offline: true };
}

// Kanal listesiyle aynı biçimde döner
export async function loadCategory(code, force = false) {
  const data = await loadFilms(force);
  const channels = data.films.filter(f => (f.lang === 'altyazi') === (code === 'film:altyazi'))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  return { code, time: data.time, channels, offline: !!data.offline };
}
