// Filmler bölümü: GitHub deposundaki film-listesi/filmler.json okunur (yeni film için uygulama güncellemesi gerekmez).
// Kaynaklar: hak sahibinin resmî YouTube kanalı (gömülü oynatıcı) ve Internet Archive'daki telifi düşmüş / açık lisanslı
// filmler (doğrudan mp4). Afiş, özet, puan ve oyuncular TMDB'den alınır (araclar/film/tmdb.mjs; anahtar uygulamada yok).
// Not: iptv-app/src/films.js aynı kuralları kullanır.
import { getText } from './net.js';
import { idbGet, idbSet } from './store.js';

const REPO = 'gokhankemecc-sys/tivibul';
const FILM_URLS = [
  `https://raw.githubusercontent.com/${REPO}/main/film-listesi/filmler.json`,
  `https://cdn.jsdelivr.net/gh/${REPO}@main/film-listesi/filmler.json`
];
const REFRESH_MS = 10 * 60e3; // yönetim sayfasından eklenen film birkaç dakikada görünsün
const CACHE_KEY = 'list:filmler2'; // "Kanal önbelleğini temizle" bunu da siler (biçim değişti: yeni anahtar)
const IMG = 'https://image.tmdb.org/t/p/';

export const CATEGORIES = [
  { code: 'film:turkce', name: 'Türkçe filmler', short: 'Türkçe', icon: '🎬' },
  { code: 'film:altyazi', name: 'Altyazılı filmler', short: 'Altyazılı', icon: '💬' },
  { code: 'film:klasik', name: 'Klasikler (orijinal dil)', short: 'Klasikler', icon: '🎞' }
];
export const isFilmCode = code => String(code).startsWith('film:');

const LANG = { yerli: 'Yerli film', dublaj: 'Türkçe dublaj', altyazi: 'Türkçe altyazılı', orijinal: 'Orijinal dil' };
const CAT_OF = { yerli: 'film:turkce', dublaj: 'film:turkce', altyazi: 'film:altyazi', orijinal: 'film:klasik' };

export const SORTS = [
  { v: 'ad', name: 'A–Z' },
  { v: 'yeni', name: 'En yeni' },
  { v: 'eski', name: 'En eski' },
  { v: 'puan', name: 'En yüksek puan' },
  { v: 'kisa', name: 'En kısa' }
];
export const DECADES = ['2020', '2010', '2000', '1990', '1980', '1970', '1960', '1950', '1940', '1930', '1920', '1910', 'eski'];
// Ünlü uyumu: on, otuz, kırk, altmış, doksan → 'lar; yirmi, elli, yetmiş, seksen, bin → 'ler
export const decadeName = d => (d === 'eski' ? '1910 öncesi' : d + (/(10|30|40|60|90)$/.test(d) ? "'lar" : "'ler"));
export const decadeOf = y => (!y ? '' : y < 1910 ? 'eski' : String(Math.floor(y / 10) * 10));

const safePath = p => (typeof p === 'string' && /^\/[\w.-]+\.(jpg|png)$/i.test(p) ? p : '');
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
const httpsUrl = v => typeof v === 'string' && v.length < 1000 && /^https:\/\/[^\s"'<>]+$/.test(v);

// Metni uygulamanın kanal biçimine çevirir; bozuk kayıtlar atlanır
export function parseFilms(text) {
  const seen = new Set();
  const out = [];
  for (const f of JSON.parse(text).filmler || []) {
    if (!f || !f.ad || !LANG[f.dil]) continue;
    const yt = /^[\w-]{11}$/.test(f.yt || '') ? f.yt : '';
    // Internet Archive: tanımlayıcı + dosya adı; yalnızca archive.org'dan oynatılır
    const ia = !yt && /^[\w.-]{3,100}$/.test(f.ia || '') && /^[^/\\?#]+\.mp4$/i.test(f.mp4 || '') ? f.ia : '';
    // Yönetim sayfasından eklenen doğrudan https video adresi (.mp4 / .m3u8 / .webm)
    const url = !yt && !ia && httpsUrl(f.url) ? f.url : '';
    if (!yt && !ia && !url) continue;
    const key = yt || (ia ? 'ia:' + ia : url);
    if (seen.has(key)) continue;
    seen.add(key);
    const genres = Array.isArray(f.tur) && f.tur.length ? f.tur.map(String) : ['Diğer'];
    // Afiş: TMDB yolu (araçlar yazar) ya da tam https resim adresi (yönetim sayfası yazar)
    const poster = safePath(f.afis) ? IMG + 'w342' + f.afis : httpsUrl(f.afis) ? f.afis : '';
    const backdrop = safePath(f.fon);
    const still = yt ? `https://i.ytimg.com/vi/${yt}/` : '';
    out.push({
      id: 'film:' + key,
      film: true,
      direct: !yt, // YouTube dışı: uygulamanın kendi oynatıcısında açılır
      added: num(f.eklendi),
      yt,
      name: String(f.ad),
      orig: String(f.orijinal || ''),
      lang: f.dil,
      cat: CAT_OF[f.dil],
      genres,
      group: genres[0],
      year: num(f.yil),
      mins: num(f.dk),
      rating: num(f.puan),
      votes: num(f.oy),
      about: str(f.ozet, 1200),
      director: str(f.yonetmen, 80),
      cast: Array.isArray(f.oyuncu) ? f.oyuncu.slice(0, 6).map(x => str(x, 60)).filter(Boolean) : [],
      imdb: /^tt\d{5,10}$/.test(f.imdb || '') ? f.imdb : '',
      source: str(f.kaynak, 60),
      cc: f.altyazi === 'dosya', // ayrı Türkçe altyazı dosyası varsa oynatıcıda açılır
      info: [f.yil, f.dk && f.dk + ' dk', LANG[f.dil], f.kaynak].filter(Boolean).join(' · '),
      poster,
      backdrop: backdrop ? IMG + 'w780' + backdrop : '',
      logo: yt ? still + 'mqdefault.jpg' : ia ? `https://archive.org/services/img/${ia}` : poster,
      thumb: yt ? still + 'hqdefault.jpg' : ia ? `https://archive.org/services/img/${ia}` : poster,
      page: yt ? 'https://www.youtube.com/watch?v=' + yt : ia ? 'https://archive.org/details/' + ia : '',
      streams: [{ url: yt ? 'https://www.youtube.com/watch?v=' + yt : ia ? `https://archive.org/download/${ia}/${encodeURIComponent(f.mp4)}` : url }]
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
  const channels = data.films.filter(f => f.cat === code).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  return { code, time: data.time, channels, offline: !!data.offline };
}

export function sortFilms(list, how) {
  const by = {
    ad: (a, b) => a.name.localeCompare(b.name, 'tr'),
    yeni: (a, b) => (b.year || 0) - (a.year || 0),
    eski: (a, b) => (a.year || 9999) - (b.year || 9999),
    puan: (a, b) => (b.votes >= 20 ? b.rating : 0) - (a.votes >= 20 ? a.rating : 0),
    kisa: (a, b) => (a.mins || 999) - (b.mins || 999)
  }[how];
  return by ? [...list].sort((a, b) => by(a, b) || a.name.localeCompare(b.name, 'tr')) : list;
}
