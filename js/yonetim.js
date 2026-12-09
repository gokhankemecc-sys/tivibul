// Yönetim sayfası: film-listesi/filmler.json dosyasını GitHub API ile günceller.
// Sayfa herkese açıktır; yazma yetkisini yalnızca kullanıcının girdiği anahtar verir.
const API = 'https://api.github.com/repos/gokhankemecc-sys/tivibul/contents/film-listesi/filmler.json';
const $ = s => document.querySelector(s);
const say = t => ($('#msg').textContent = t);
let token = sessionStorage.getItem('tb-token') || '';

async function gh(url, options = {}) {
  const r = await fetch(url, { ...options, cache: 'no-store', headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' } });
  if (r.ok) return r.json();
  if (r.status === 401) throw new Error('Anahtar geçersiz ya da süresi dolmuş.');
  if (r.status === 403 || r.status === 404) throw new Error('Anahtarın bu depoya yazma / okuma yetkisi yok.');
  if (r.status === 409) throw new Error('Liste bu sırada değişti, tekrar dene.');
  throw new Error('GitHub hatası: ' + r.status);
}

async function read() {
  const file = await gh(API + '?ref=main');
  const bytes = Uint8Array.from(atob(file.content.replace(/\s/g, '')), c => c.charCodeAt(0));
  const text = new TextDecoder().decode(bytes);
  return { sha: file.sha, text, films: JSON.parse(text).filmler };
}

async function write(sha, text, message) {
  JSON.parse(text); // bozuk dosya gönderilmesin
  const bin = Array.from(new TextEncoder().encode(text), b => String.fromCharCode(b)).join('');
  await gh(API, { method: 'PUT', body: JSON.stringify({ message, content: btoa(bin), sha, branch: 'main' }) });
}

const keyOf = f => f.yt || f.url;

function show(films) {
  const mine = films.filter(f => f.eklendi).sort((a, b) => b.eklendi - a.eklendi);
  $('#list').replaceChildren(...mine.map(f => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = f.yil ? `${f.ad} (${f.yil})` : f.ad;
    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = 'Sil';
    del.onclick = () => confirm(`“${f.ad}” listeden silinsin mi?`) && run(del, () => remove(keyOf(f)));
    li.append(name, del);
    return li;
  }));
  if (!mine.length) $('#list').textContent = 'Henüz yok.';
}

async function run(button, job) {
  button.disabled = true;
  say('Bekle…');
  try { await job(); } catch (e) { say(e.message); }
  button.disabled = false;
}

async function connect() {
  const { films } = await read();
  sessionStorage.setItem('tb-token', token);
  $('#panel').hidden = false;
  $('#token').value = '';
  show(films);
  say('Bağlandı.');
}

async function remove(key) {
  const { sha, text } = await read();
  const kept = text.split('\n').filter(line => {
    try { const f = JSON.parse(line.trim().replace(/,$/, '')); return !(f.eklendi && keyOf(f) === key); } catch { return true; }
  }).join('\n').replace(/,(\s*\])/, '$1');
  await write(sha, kept, 'Film silindi (yonetim)');
  show(JSON.parse(kept).filmler);
  say('Silindi.');
}

export function youTubeId(link) {
  const u = new URL(link);
  const host = u.hostname.replace(/^(www|m)\./, '');
  if (host === 'youtu.be') return u.pathname.slice(1, 12);
  if (host !== 'youtube.com') return '';
  const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/);
  const id = m ? m[1] : u.searchParams.get('v') || '';
  if (!/^[\w-]{11}$/.test(id)) throw new Error('Bu YouTube bağlantısında video bulunamadı.');
  return id;
}

async function add() {
  const link = $('#link').value.trim();
  if (!link.startsWith('https://')) throw new Error('Bağlantı https:// ile başlamalı.');
  const yt = youTubeId(link);
  if (!yt && !/\.(mp4|m3u8|webm)$/i.test(new URL(link).pathname)) throw new Error('YouTube bağlantısı ya da .mp4 / .m3u8 / .webm adresi ver.');
  const film = yt ? { yt } : { url: link };
  film.ad = $('#ad').value.trim();
  if (!film.ad) throw new Error('Film adını yaz.');
  if ($('#yil').value) film.yil = Number($('#yil').value);
  film.dil = $('#dil').value;
  const tur = $('#tur').value.split(',').map(s => s.trim()).filter(Boolean);
  film.tur = tur.length ? tur : ['Diğer'];
  if ($('#afis').value) film.afis = $('#afis').value.trim();
  film.kaynak = 'Yönetici';
  film.eklendi = Date.now();
  const { sha, text, films } = await read();
  if (films.some(f => keyOf(f) === keyOf(film))) throw new Error('Bu film listede zaten var.');
  const next = text.replace(/("filmler"\s*:\s*\[)/, m => `${m}\n  ${JSON.stringify(film)}${films.length ? ',' : ''}`);
  await write(sha, next, 'Film eklendi (yonetim)');
  $('#add').reset();
  show(JSON.parse(next).filmler);
  say('Eklendi. Ana sayfada yaklaşık 10-15 dakika içinde görünür.');
}

$('#login').onsubmit = e => { e.preventDefault(); token = $('#token').value.trim(); run(e.submitter, connect); };
$('#add').onsubmit = e => { e.preventDefault(); run(e.submitter, add); };
if (token) connect().catch(e => say(e.message));
