import { COUNTRIES } from './sources.js';
import { load, save } from './store.js';
import { isNative, platform, plugin } from './net.js';
import * as Lists from './lists.js';
import * as Films from './films.js';
import * as Series from './series.js';
import * as Epg from './epg.js';
import * as Health from './health.js';
import * as Speed from './speedtest.js';
import * as Update from './update.js';
import { play } from './player.js';
import * as YT from './youtube.js';
import * as Home from './home.js';
import * as Login from './login.js';
import { APP_VERSION } from './config.js';
import './tv.js'; // kumanda / D-pad ile gezinme (Android TV)

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtHM = t => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

const state = {
  code: load('lastCode', 'tr'),
  mode: 'list',            // 'list' | 'fav'
  lists: {},               // code -> channels
  epg: {},                 // kanal id -> programlar
  epgInfo: {},
  health: {},              // code -> {id: bool}
  healthRun: null,
  group: 'Tümü',
  query: '',
  filmSort: load('filmSort', 'ad'), // Films.SORTS
  filmDecade: ''                   // '' | Films.DECADES
};

// ================= GÖRÜNÜM / TERCİHLER =================
const ACCENTS = ['#e3302f', '#f26b1d', '#e5a50a', '#1fa35b', '#0ea5a4', '#2f6fe3', '#7c4ddb', '#d9367a'];
const DEF = { theme: 'dark', accent: '#e3302f', font: 15, logos: true, showNow: true, healthCheck: true, hideDead: false };
const prefs = () => ({ ...DEF, ...load('look', {}) });
const setPref = p => { save('look', { ...prefs(), ...p }); applyLook(); renderSettings(); };
const sysDark = matchMedia('(prefers-color-scheme: dark)');

function lighten(hex, t) {
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v + (255 - v) * t));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}
function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
    .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
}
function applyLook() {
  const p = prefs(), r = document.documentElement;
  const dark = p.theme === 'dark' || (p.theme === 'system' && sysDark.matches);
  r.dataset.theme = dark ? 'dark' : 'light';
  r.style.setProperty('--accent', p.accent);
  r.style.setProperty('--accent2', lighten(p.accent, 0.22));
  r.style.setProperty('--on-accent', lum(p.accent) > 0.45 ? '#111' : '#fff');
  r.style.setProperty('--font', p.font + 'px');
  document.body.classList.toggle('hide-logos', !p.logos);
  const SB = plugin('StatusBar');
  if (SB) {
    SB.setStyle({ style: dark ? 'DARK' : 'LIGHT' }).catch(() => {});
    if (platform === 'android') SB.setBackgroundColor({ color: dark ? '#161a21' : '#ffffff' }).catch(() => {});
  }
}
sysDark.addEventListener('change', applyLook);

// ================= KÜÇÜK YARDIMCILAR =================
let toastTimer;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}
const favs = () => load('favs', {});
const failed = () => load('failedStreams', {});
const recentlyFailed = url => { const t = failed()[url]; return t && Date.now() - t < 3600e3; };
function markFailed(urls) { const f = failed(); urls.forEach(u => (f[u] = Date.now())); save('failedStreams', f); }
function markOk(url) { const f = failed(); if (f[url]) { delete f[url]; save('failedStreams', f); } }

const GROUPS = {
  General: 'Genel', News: 'Haber', Sports: 'Spor', Entertainment: 'Eğlence', Music: 'Müzik', Kids: 'Çocuk', Movies: 'Film',
  Religious: 'Dini', Documentary: 'Belgesel', Culture: 'Kültür', Education: 'Eğitim', Lifestyle: 'Yaşam', Business: 'Ekonomi',
  Cooking: 'Yemek', Travel: 'Gezi', Series: 'Dizi', Animation: 'Animasyon', Family: 'Aile', Classic: 'Klasik', Science: 'Bilim',
  Weather: 'Hava Durumu', Outdoor: 'Doğa', Auto: 'Otomobil', Comedy: 'Komedi', Legislative: 'Meclis', Shop: 'Alışveriş', Undefined: 'Diğer'
};
// Bir film birden fazla türde görünebilir; kanalların tek grubu vardır
const groupsOf = c => (c.episode ? [c.season ? `${c.season}. Sezon` : 'Bölümler']
  : (c.film || c.isSeries) && state.mode !== 'fav' ? c.genres : [c.film ? 'Film' : c.episode ? 'Dizi' : groupLabel(c.group)]);
const isVod = code => Films.isFilmCode(code) || Series.isSeriesCode(code); // film / dizi: yayın akışı ve canlı kontrolü yok
const listName = code => (Series.isEpisodesCode(code) ? (state.seriesName || 'Bölümler')
  : ([...Films.CATEGORIES, ...Series.CATEGORIES].find(c => c.code === code) || {}).name || Lists.listName(code));
const groupLabel = g => { const f = (g || 'Undefined').split(';')[0].trim() || 'Undefined'; return GROUPS[f] || f; };

// ================= SAYFALAR =================
function markTab(id, mode) {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.page === id && (!b.dataset.mode || b.dataset.mode === mode)));
}
function showPage(id, mode) {
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === id));
  markTab(id, mode);
  const onChannels = id === 'pageChannels';
  $('#listPick').style.visibility = onChannels && mode !== 'fav' ? 'visible' : 'hidden';
  $('#refreshBtn').style.visibility = onChannels && mode !== 'fav' ? 'visible' : 'hidden';
  if (onChannels) {
    state.mode = mode === 'fav' ? 'fav' : 'list';
    if (mode === 'fav') { $('#listTitle').textContent = 'Favorilerim'; renderChannels(); updateStatus(); }
    else if (mode === 'film') openList(Films.isFilmCode(state.code) ? state.code : load('lastFilm', 'film:turkce'));
    else if (mode === 'dizi') openList(Series.isSeriesCode(state.code) ? state.code : load('lastDizi', 'dizi:turkce'));
    else openList(isVod(state.code) ? load('lastTv', 'tr') : state.code);
  }
  if (id === 'pageHome') openHome();
  if (id === 'pagePlaylists') renderPlaylists();
  if (id === 'pageSettings') renderSettings();
}
document.querySelectorAll('#tabs button').forEach(b => (b.onclick = () => showPage(b.dataset.page, b.dataset.mode)));

// ================= ANA SAYFA (geniş ekran) =================
const home = { films: [], loading: false };
const homeActive = () => $('#pageHome').classList.contains('active');

function renderHome() {
  if (!homeActive()) return;
  const hidden = prefs().hideDead && prefs().healthCheck ? state.health[state.code] || {} : {};
  Home.render($('#pageHome'), {
    channels: (state.lists[state.code] || []).filter(c => hidden[c.id] !== false),
    films: home.films,
    message: home.loading ? 'Kanal listesi yükleniyor…' : 'Liste indirilemedi. İnterneti kontrol edip yeniden deneyin.'
  }, {
    nowNext: c => (prefs().showNow ? nowNext(c) : null),
    groupLabel,
    fmtHM,
    play: (c, list) => { state.shown = list; playChannel(c); }, // ⏮ / ⏭ rafın sırasıyla gezer
    schedule: (c, list) => { state.shown = list; showSchedule(c); },
    allChannels: group => { showPage('pageChannels', 'list'); state.group = group; },
    allFilms: () => showPage('pageChannels', 'film')
  });
}

async function openHome() {
  const code = load('lastTv', 'tr');
  state.code = code;
  state.mode = 'list';
  state.group = 'Tümü';
  save('lastCode', code);
  $('#listTitle').textContent = listName(code);
  home.loading = true;
  renderHome();
  Films.loadCategory('film:turkce').then(d => { home.films = d.channels; renderHome(); }).catch(() => {});
  let data;
  try {
    data = await Lists.loadList(code, false, upd => { state.lists[upd.code] = upd.channels; if (state.code === upd.code) renderHome(); });
  } catch { data = null; }
  if (state.code !== code) return;
  home.loading = false;
  if (data) { state.lists[code] = data.channels; state.listInfo = data; }
  renderHome();
  if (data) loadEpg(code);
}
setInterval(renderHome, 60000);
// Pencere daralırsa telefon görünümüne dönülür
Home.wide.addEventListener('change', e => { if (!e.matches && homeActive()) showPage('pageChannels', 'list'); });

// ================= LİSTE AÇMA =================
async function openList(code, force = false) {
  state.code = code;
  state.group = 'Tümü';
  save('lastCode', code);
  const film = Films.isFilmCode(code), dizi = Series.isSeriesCode(code), eps = Series.isEpisodesCode(code);
  save(film ? 'lastFilm' : dizi ? 'lastDizi' : 'lastTv', code);
  markTab('pageChannels', film ? 'film' : dizi ? 'dizi' : 'list');
  $('#search').value = ''; state.query = '';
  $('#search').placeholder = film ? 'Film ara…' : eps ? 'Bölüm ara…' : dizi ? 'Dizi ara…' : 'Kanal veya program ara…';
  $('#listTitle').textContent = listName(code);
  $('#listStatus').textContent = film ? 'Film listesi yükleniyor…' : dizi ? 'Dizi listesi yükleniyor…' : force ? 'Kaynaklar internetten yeniden aranıyor…' : 'Kanal listesi yükleniyor…';
  if (!state.lists[code] || force) $('#channelList').innerHTML = '';
  const data = film ? await Films.loadCategory(code, force) : dizi ? await Series.loadCategory(code, force) : await Lists.loadList(code, force, upd => { state.lists[upd.code] = upd.channels; if (state.code === upd.code && state.mode === 'list') renderChannels(); });
  if (state.code !== code) return;
  state.lists[code] = data.channels;
  state.listInfo = data;
  if (code.startsWith('pl:') && !data.offline) Lists.setPlaylistCount(code.slice(3), data.channels.length);
  if (eps && data.series) { state.seriesName = data.series.name; $('#listTitle').textContent = data.series.name; }
  if (state.mode === 'list') renderChannels();
  updateStatus();
  if (eps) scrollToResume();
  if (film || dizi) return; // film ve dizilerde yayın akışı ve canlı yayın kontrolü yok
  loadEpg(code);
  startHealth(code);
}

async function loadEpg(code, force = false) {
  if (isVod(code)) return;
  try {
    const d = await Epg.getEpg(code, force);
    Object.assign(state.epg, d.programmes || {});
    state.epgInfo[code] = d;
    if (state.code === code || state.mode === 'fav') { refreshNow(); updateStatus(); renderHome(); }
  } catch {}
}

function startHealth(code) {
  if (isVod(code) || !prefs().healthCheck || !Health.available()) return;
  const list = state.lists[code] || [];
  state.health[code] = state.health[code] || {};
  const run = (state.healthRun = { code, done: 0, ok: 0, total: list.length, finished: false });
  updateStatus();
  Health.checkList(list, (id, ok) => {
    state.health[code][id] = ok;
    run.done++; if (ok) run.ok++;
    if (state.code === code && state.mode === 'list') {
      const li = document.querySelector(`#channelList li[data-id="${CSS.escape(id)}"]`);
      if (li) { li.classList.toggle('h-ok', ok); li.classList.toggle('h-bad', !ok); }
      throttleStatus();
    }
  }, () => {
    run.finished = true;
    if (state.code === code) { updateStatus(); if (prefs().hideDead) renderChannels(); }
  });
}
let stT;
const throttleStatus = () => { if (!stT) stT = setTimeout(() => { stT = null; updateStatus(); }, 400); };

function updateStatus() {
  const parts = [];
  if (state.mode === 'fav') {
    parts.push(`${Object.keys(favs()).length} favori`);
  } else {
    const d = state.listInfo;
    const n = (state.lists[state.code] || []).length;
    if (d && d.code === state.code) {
      if (d.offline && !n) parts.push(state.code.startsWith('pl:') ? 'Bu liste şu anda açılamıyor.' : 'Liste indirilemedi. İnterneti kontrol edip ⟳ yenileyin.');
      else parts.push(`${n} ${Films.isFilmCode(state.code) ? 'film' : Series.isEpisodesCode(state.code) ? 'bölüm' : Series.isSeriesCode(state.code) ? 'dizi' : 'kanal'}${d.offline ? ' (çevrimdışı)' : ''}`);
    }
    const run = state.healthRun;
    if (run && run.code === state.code && prefs().healthCheck) parts.push(run.finished ? `✔ ${run.ok} yayında` : `kontrol ${run.done}/${run.total}`);
    const e = state.epgInfo[state.code];
    if (e && e.matched) parts.push(`📅 ${e.matched} akış`);
  }
  $('#listStatus').textContent = parts.join(' · ');
  const hd = $('#hideDeadBtn');
  hd.hidden = state.mode === 'fav' || isVod(state.code) || !prefs().healthCheck || !Health.available();
  hd.classList.toggle('active', prefs().hideDead);
}
$('#hideDeadBtn').onclick = () => { setPref({ hideDead: !prefs().hideDead }); renderChannels(); updateStatus(); };
$('#refreshBtn').onclick = () => { if (state.mode === 'list') { openList(state.code, true); } };

// ================= KANAL LİSTESİ =================
function nowNext(ch, t = Date.now()) {
  const p = ch && state.epg[ch.id];
  if (!p || !p.length) return null;
  const i = p.findIndex(x => x.s <= t && x.e > t);
  return { cur: i >= 0 ? p[i] : null, next: i >= 0 ? p[i + 1] : p.find(x => x.s > t), all: p };
}

function currentList() {
  return state.mode === 'fav' ? Object.values(favs()).sort((a, b) => a.name.localeCompare(b.name, 'tr')) : (state.lists[state.code] || []);
}

function renderChannels() {
  const list = currentList();
  const p = prefs();
  const found = [...new Set(list.flatMap(groupsOf))];
  const filmList = state.mode === 'list' && Films.isFilmCode(state.code);
  const vodList = state.mode === 'list' && isVod(state.code);
  if (vodList) found.sort((a, b) => a.localeCompare(b, 'tr', { numeric: true }));
  const groups = ['Tümü', ...found];
  if (!groups.includes(state.group)) state.group = 'Tümü';
  const bar = $('#groupBar');
  bar.innerHTML = '';
  // Bölüm listesinde diziler listesine dönüş
  if (state.mode === 'list' && Series.isEpisodesCode(state.code)) {
    const b = document.createElement('button');
    b.className = 'chip back';
    b.textContent = '← Diziler';
    b.onclick = () => openList(state.seriesParent || 'dizi:turkce');
    bar.appendChild(b);
  }
  // Filmlerde önce dil seçimi (Türkçe / Altyazılı), sonra türler
  if (filmList) {
    for (const c of Films.CATEGORIES) {
      const b = document.createElement('button');
      b.className = 'chip lang' + (c.code === state.code ? ' active' : '');
      b.textContent = `${c.icon} ${c.short}`;
      b.onclick = () => openList(c.code);
      bar.appendChild(b);
    }
  }
  if (groups.length > 2) {
    for (const g of groups) {
      const b = document.createElement('button');
      b.className = 'chip' + (g === state.group ? ' active' : '');
      b.textContent = g;
      b.onclick = () => { state.group = g; renderChannels(); };
      bar.appendChild(b);
    }
  }
  $('#filmBar').hidden = !filmList;
  if (filmList) fillFilmBar(list);
  const q = state.query.toLocaleLowerCase('tr');
  const h = state.mode === 'fav' ? {} : (state.health[state.code] || {});
  const hideDead = p.hideDead && p.healthCheck && state.mode !== 'fav';
  const has = s => (s || '').toLocaleLowerCase('tr').includes(q);
  let items = list.filter(c =>
    (state.group === 'Tümü' || groupsOf(c).includes(state.group)) &&
    (!filmList || !state.filmDecade || Films.decadeOf(c.year) === state.filmDecade) &&
    (!q || has(c.name) || has(c.orig) || (c.film && (has(c.director) || (c.cast || []).some(has))) || (p.showNow && has(nowNext(c)?.cur?.t))) &&
    !(hideDead && h[c.id] === false));
  if (filmList) items = Films.sortFilms(items, state.filmSort);
  state.shown = items; // ⏮ / ⏭ bu sırayla gezer

  const ul = $('#channelList');
  ul.innerHTML = '';
  ul.classList.toggle('film-grid', filmList);
  if (filmList && items.length) return renderFilmGrid(ul, items);
  if (!items.length) {
    const msg = state.mode === 'fav' && !list.length ? 'Henüz favori yok. Kanal listesinde ☆ simgesine dokunarak ekleyebilirsin.'
      : list.length ? `Aramaya uygun ${filmList ? 'film' : Series.isEpisodesCode(state.code) ? 'bölüm' : Series.isSeriesCode(state.code) ? 'dizi' : 'kanal'} yok.` : '';
    if (msg) ul.innerHTML = `<li class="empty">${esc(msg)}</li>`;
    return;
  }
  const f = favs();
  const w = Series.watched();
  const frag = document.createDocumentFragment();
  for (const c of items) {
    const li = document.createElement('li');
    li.dataset.id = c.id;
    if (h[c.id] === true) li.classList.add('h-ok');
    if (h[c.id] === false) li.classList.add('h-bad');
    if (c.episode && w[c.id]) li.classList.add('watched');
    const logo = c.logo
      ? `<img class="ch-logo" loading="lazy" referrerpolicy="no-referrer" src="${esc(c.logo)}" alt="">`
      : `<div class="ch-logo ph">${esc(c.name.slice(0, 3).toUpperCase())}</div>`;
    li.innerHTML = `${logo}<div class="ch-text"><div class="ch-name">${esc(c.name)}</div><div class="ch-now"></div></div>
      <span class="h-dot"></span>
      <button class="ch-btn info" aria-label="${c.film ? 'Film bilgisi' : c.isSeries ? 'Dizi bilgisi' : c.episode ? 'Bölüm bilgisi' : 'Yayın akışı'}">ⓘ</button>
      <button class="ch-btn fav${f[c.id] ? ' fav-on' : ''}" aria-label="Favori">${f[c.id] ? '★' : '☆'}</button>`;
    const img = li.querySelector('img');
    if (img) img.onerror = () => { const d = document.createElement('div'); d.className = 'ch-logo ph'; d.textContent = c.name.slice(0, 3).toUpperCase(); img.replaceWith(d); };
    fillNow(li, c);
    li.onclick = e => {
      if (e.target.closest('.fav')) return toggleFav(c, li);
      if (e.target.closest('.info')) return showSchedule(c);
      if (c.isSeries) return openSeries(c);
      playChannel(c);
    };
    frag.appendChild(li);
  }
  ul.appendChild(frag);
}

// ================= FİLM ARŞİVİ (afiş ızgarası) =================
function fillFilmBar(list) {
  const sort = $('#filmSort'), dec = $('#filmDecade');
  sort.innerHTML = Films.SORTS.map(s => `<option value="${s.v}"${s.v === state.filmSort ? ' selected' : ''}>↕ ${esc(s.name)}</option>`).join('');
  const have = new Set(list.map(c => Films.decadeOf(c.year)));
  if (state.filmDecade && !have.has(state.filmDecade)) state.filmDecade = '';
  dec.innerHTML = `<option value="">📅 Tüm yıllar</option>` + Films.DECADES.filter(d => have.has(d))
    .map(d => `<option value="${d}"${d === state.filmDecade ? ' selected' : ''}>${esc(Films.decadeName(d))}</option>`).join('');
}
$('#filmSort').onchange = e => { state.filmSort = e.target.value; save('filmSort', state.filmSort); renderChannels(); $('#channelList').scrollTop = 0; };
$('#filmDecade').onchange = e => { state.filmDecade = e.target.value; renderChannels(); $('#channelList').scrollTop = 0; };

const posterPh = c => { const d = document.createElement('div'); d.className = 'fc-img ph'; d.textContent = c.name; return d; };
const fmtRating = c => (c.rating && c.votes >= 5 ? c.rating.toFixed(1) : '');

function renderFilmGrid(ul, items) {
  const f = favs();
  const frag = document.createDocumentFragment();
  for (const c of items) {
    const li = document.createElement('li');
    li.className = 'fc';
    li.dataset.id = c.id;
    li.tabIndex = 0;
    const r = fmtRating(c);
    // TMDB afişi yoksa videonun kapak karesi kırpılarak gösterilir
    li.innerHTML = `<div class="fc-pic"><img class="fc-img${c.poster ? '' : ' crop'}" loading="lazy" referrerpolicy="no-referrer" alt="">
        ${r ? `<span class="fc-rate">★ ${r}</span>` : ''}${f[c.id] ? '<span class="fc-fav">★</span>' : ''}
        ${c.lang === 'dublaj' ? '<span class="fc-tag">Dublaj</span>' : c.lang === 'altyazi' ? '<span class="fc-tag">Altyazı</span>' : ''}</div>
      <div class="fc-name"></div><div class="fc-sub"></div>`;
    li.querySelector('.fc-name').textContent = c.name;
    li.querySelector('.fc-sub').textContent = [c.year, c.mins && c.mins + ' dk'].filter(Boolean).join(' · ');
    const img = li.querySelector('img');
    if (!c.poster && !c.thumb) img.replaceWith(posterPh(c)); // resmi olmayan doğrudan video
    else img.src = c.poster || c.thumb;
    img.onerror = () => {
      if (c.poster && img.src !== c.thumb) { img.classList.add('crop'); img.src = c.thumb; }
      else img.replaceWith(posterPh(c));
    };
    li.onclick = () => showFilm(c);
    li.onkeydown = e => { if (e.key === 'Enter') showFilm(c); };
    frag.appendChild(li);
  }
  ul.appendChild(frag);
}

// Eski sürümde favorilere eklenen filmlerde yeni alanlar yok
function filmYt(c) { return c.yt ?? (/^film:[\w-]{11}$/.test(c.id) ? c.id.slice(5) : ''); }
function showFilm(c) {
  const yt = filmYt(c);
  c = { genres: [], cast: [], thumb: yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : c.logo, ...c, yt };
  const f = favs();
  const r = fmtRating(c);
  const meta = [c.year, c.mins && c.mins + ' dk', { yerli: 'Yerli', dublaj: 'Türkçe dublaj', altyazi: 'Türkçe altyazılı', orijinal: 'Orijinal dil' }[c.lang]].filter(Boolean);
  const src = c.yt ? `${c.source || 'Yapımcı'} · resmî YouTube kanalı`
    : c.id.startsWith('film:ia:') ? `Internet Archive${c.source ? ' · ' + c.source : ''}` : c.source || 'Doğrudan video';
  const fromTmdb = String(c.poster || '').includes('image.tmdb.org') || c.about || r;
  let html = `<div class="fd">
    <div class="fd-hero"${c.backdrop ? ` style="background-image:url('${esc(c.backdrop)}')"` : ''}>
      <img class="fd-poster${c.poster ? '' : ' crop'}" referrerpolicy="no-referrer" src="${esc(c.poster || c.thumb)}" alt="">
      <div class="fd-head"><div class="sh-title">${esc(c.name)}</div>
        ${c.orig && c.orig !== c.name ? `<div class="muted small">${esc(c.orig)}</div>` : ''}
        <div class="fd-meta">${meta.map(esc).join(' · ')}${r ? ` <span class="fd-rate">★ ${r}<small>/10</small></span>` : ''}</div>
      </div>
    </div>
    <div class="fd-genres">${c.genres.filter(g => g !== 'Diğer').map(g => `<span class="chip small">${esc(g)}</span>`).join('')}</div>
    <div class="fd-btns"><button class="btn primary" id="fdPlay">▶ İzle</button>
      <button class="btn" id="fdFav">${f[c.id] ? '★ Favoride' : '☆ Favori'}</button></div>
    ${c.about ? `<p class="fd-about">${esc(c.about)}</p>` : ''}
    ${c.director ? `<p class="small"><span class="muted">Yönetmen:</span> ${esc(c.director)}</p>` : ''}
    ${c.cast.length ? `<p class="small"><span class="muted">Oyuncular:</span> ${esc(c.cast.join(', '))}</p>` : ''}
    <p class="small muted">Kaynak: ${esc(src)}${c.lang === 'orijinal' ? ' · Türkçe altyazı yok' : ''}</p>
    ${fromTmdb ? '<p class="small muted tmdb-note"><span class="tmdb-badge">TMDB</span> Afiş, özet ve puan TMDB\'den alınır.</p>' : ''}
  </div>`;
  openSheet(html);
  const pimg = $('#sheetBody .fd-poster');
  if (!c.poster && !c.thumb) pimg.remove();
  pimg.onerror = () => { if (c.poster && !pimg.src.includes(c.thumb)) { pimg.classList.add('crop'); pimg.src = c.thumb; } else pimg.remove(); };
  $('#fdPlay').onclick = () => { closeSheet(); playChannel(c); };
  $('#fdFav').onclick = () => {
    const ff = favs();
    if (ff[c.id]) delete ff[c.id]; else ff[c.id] = c;
    save('favs', ff);
    $('#fdFav').textContent = ff[c.id] ? '★ Favoride' : '☆ Favori';
    const card = document.querySelector(`#channelList li.fc[data-id="${CSS.escape(c.id)}"] .fc-pic`);
    if (card) { card.querySelector('.fc-fav')?.remove(); if (ff[c.id]) card.insertAdjacentHTML('beforeend', '<span class="fc-fav">★</span>'); }
    if (state.mode === 'fav') { renderChannels(); updateStatus(); }
    toast(ff[c.id] ? `${c.name} favorilere eklendi` : `${c.name} favorilerden çıkarıldı`, 1600);
  };
}

function fillNow(li, ch) {
  const el = li.querySelector('.ch-now');
  if (!el) return; // film ızgarasındaki kartlarda "şimdi" satırı yok
  if (ch.film || ch.isSeries || ch.episode) { el.textContent = ch.info; return; }
  const nn = prefs().showNow ? nowNext(ch) : null;
  if (!nn || !nn.cur) { el.innerHTML = ''; return; }
  const pct = Math.min(100, ((Date.now() - nn.cur.s) / (nn.cur.e - nn.cur.s)) * 100);
  el.innerHTML = `${esc(nn.cur.t)}<div class="ch-bar"><i style="width:${pct.toFixed(0)}%"></i></div>`;
}
function refreshNow() {
  const byId = new Map(currentList().map(c => [c.id, c]));
  document.querySelectorAll('#channelList li[data-id]').forEach(li => { const c = byId.get(li.dataset.id); if (c) fillNow(li, c); });
}
setInterval(refreshNow, 30000);

function toggleFav(c, li) {
  const f = favs();
  if (f[c.id]) delete f[c.id]; else f[c.id] = c;
  save('favs', f);
  if (state.mode === 'fav') { renderChannels(); updateStatus(); return; }
  const b = li.querySelector('.fav');
  b.classList.toggle('fav-on', !!f[c.id]);
  b.textContent = f[c.id] ? '★' : '☆';
  toast(f[c.id] ? `${c.name} favorilere eklendi` : `${c.name} favorilerden çıkarıldı`, 1600);
}

let searchT;
$('#search').addEventListener('input', e => { clearTimeout(searchT); searchT = setTimeout(() => { state.query = e.target.value; renderChannels(); }, 150); });

// ================= OYNATMA =================
// Oynatıcıdaki ⏮ / ⏭: listede o an görünen sıradaki (tür, arama, favoriler dahil) önceki / sonraki kanal açılır
function neighbor(ch, dir) {
  const list = (state.shown || []).filter(c => !c.film);
  if (!list.length) return null;
  const i = list.findIndex(c => c.id === ch.id);
  // Dizi bölümlerinde başa/sona sarılmaz: ilk bölümde önceki, son bölümde sonraki yok
  if (ch.episode && i >= 0 && (i + dir < 0 || i + dir >= list.length)) return null;
  const n = list[i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length];
  return n && !(n.id === ch.id && list.length < 2) ? n : null;
}
const navNamesFor = ch => ({ prev: neighbor(ch, -1)?.name || '', next: neighbor(ch, 1)?.name || '' });

function jumpFrom(ch, dir, hops = 0) {
  const next = neighbor(ch, dir);
  if (!next) return;
  toast(`${dir > 0 ? '⏭' : '⏮'} ${next.name}`, 1400);
  return playChannel(next, false, dir, hops);
}

// navDir/hops: ⏮ / ⏭ ile açıldıysa yön ve art arda açılamayan kanal sayısı
async function playChannel(ch, retried = false, navDir = 0, hops = 0) {
  // Film: canlı yayın araması yapılmaz. YouTube filmi resmî gömülü oynatıcıda, Internet Archive filmi
  // doğrudan mp4 olarak oynatıcıda açılır
  if (ch.film) {
    const yt = filmYt(ch);
    if (yt) return YT.play({ title: ch.name, subtitle: ch.info, videoId: yt, cc: ch.cc });
    try {
      const r = await play({ title: ch.name, subtitle: ch.info, streams: ch.streams });
      if (r && !r.ok && !r.closed) toast(`“${ch.name}” şu anda açılamadı. İnterneti kontrol edip yeniden deneyin.`, 3500);
    } catch (e) { toast('Oynatıcı açılamadı: ' + (e.message || e)); }
    return;
  }
  // Dizi bölümü: izlendi olarak işaretlenir; ⏮ / ⏭ önceki / sonraki bölümü açar
  if (ch.episode) {
    Series.markWatched(ch);
    const li = document.querySelector(`#channelList li[data-id="${CSS.escape(ch.id)}"]`);
    if (li) li.classList.add('watched');
    const r = await YT.play({ title: `${ch.series} · ${ch.name}`, subtitle: ch.info, videoId: ch.id.slice(6), nav: true, navNames: { ...navNamesFor(ch), unit: 'bölüm' } });
    if (r && r.jump) jumpFrom(ch, r.jump);
    return;
  }
  const streams = [...ch.streams].sort((a, b) => (recentlyFailed(a.url) ? 1 : 0) - (recentlyFailed(b.url) ? 1 : 0));
  const nn = nowNext(ch);
  const subtitle = nn && nn.cur ? `Şimdi: ${nn.cur.t} (${fmtHM(nn.cur.s)}–${fmtHM(nn.cur.e)})` : (ch.geo ? 'Bölge kısıtlı olabilir' : '');
  save('lastChannel', { id: ch.id, name: ch.name });
  const ytStreams = streams.filter(s => YT.isYouTube(s.url));
  const direct = streams.filter(s => !YT.isYouTube(s.url));
  const tryYouTube = async () => {
    for (const s of ytStreams) {
      toast('YouTube yayını aranıyor…', 1500);
      const r = await YT.resolve(s.url);
      if (r.live && r.videoId) {
        markOk(s.url);
        const yr = await YT.play({ title: ch.name, subtitle, videoId: r.videoId, nav: true, navNames: navNamesFor(ch) });
        if (yr && yr.jump) jumpFrom(ch, yr.jump);
        return true;
      }
      markFailed([s.url]);
    }
    return false;
  };
  // Kanalın ilk kaynağı YouTube ise önce onu dene
  if (ytStreams.length && YT.isYouTube(ch.streams[0].url) && await tryYouTube()) return;
  let res = { ok: false, failed: [] };
  if (direct.length) {
    try { res = await play({ title: ch.name, subtitle, streams: direct, nav: true, navNames: navNamesFor(ch) }); } catch (e) { toast('Oynatıcı açılamadı: ' + (e.message || e)); return; }
    if (res && res.jump) {
      if (res.ok) markOk(direct[res.index || 0].url);
      else if (res.failed && res.failed.length) markFailed(res.failed); // kullanıcı geçmeden önce açılamayanlar
      return jumpFrom(ch, res.jump);
    }
    if (res && res.ok) { markOk(direct[res.index || 0].url); return; }
    if (res && res.closed) return;
    markFailed(res?.failed || direct.map(s => s.url));
  }
  if (ytStreams.length && !YT.isYouTube(ch.streams[0].url) && await tryYouTube()) return;
  // ⏮ / ⏭ ile gelinen kanal açılmadıysa aynı yönde sıradakine geç (en çok 8 kanal)
  if (navDir && hops < 8) {
    const li = document.querySelector(`#channelList li[data-id="${CSS.escape(ch.id)}"]`);
    if (li) li.classList.add('h-bad');
    toast(`“${ch.name}” açılmadı, sıradaki kanala geçiliyor…`, 1800);
    return jumpFrom(ch, navDir, hops + 1);
  }
  // Tüm adresler kapalı: listeyi internetten yeniden bul, yeni adres varsa dene
  if (!retried && state.mode === 'list') {
    toast('Yayın adresi kapanmış görünüyor, yeni adres aranıyor…', 3500);
    const data = await Lists.loadList(state.code, true);
    state.lists[state.code] = data.channels;
    const fresh = data.channels.find(x => x.id === ch.id || x.name === ch.name);
    const tried = new Set(streams.map(s => s.url));
    if (fresh && fresh.streams.some(s => !tried.has(s.url))) {
      renderChannels();
      return playChannel({ ...fresh, streams: fresh.streams.filter(s => !tried.has(s.url)) }, true);
    }
  }
  toast(`“${ch.name}” şu anda yayında değil ya da bölgenizde açılmıyor.`, 3500);
  const li = document.querySelector(`#channelList li[data-id="${CSS.escape(ch.id)}"]`);
  if (li) li.classList.add('h-bad');
}

// ================= DİZİLER =================
function openSeries(s) {
  state.seriesParent = Series.isSeriesCode(state.code) && !Series.isEpisodesCode(state.code) ? state.code : (state.seriesParent || 'dizi:turkce');
  state.seriesName = s.name;
  openList('bolum:' + s.slug);
}
// En son izlenen bölüm vurgulanır ve görünür yapılır
function scrollToResume() {
  const w = Series.watched();
  const last = (state.lists[state.code] || []).filter(e => w[e.id]).sort((a, b) => w[b.id] - w[a.id])[0];
  if (!last) return;
  const li = document.querySelector(`#channelList li[data-id="${CSS.escape(last.id)}"]`);
  if (li) { li.classList.add('resume'); li.scrollIntoView({ block: 'center' }); }
}
Series.hasSubtitled().then(v => (state.hasSubSeries = v)).catch(() => {});

// ================= ALT SAYFA =================
function openSheet(html) {
  $('#sheetBody').innerHTML = html;
  $('#sheet').hidden = false;
  $('#sheetBack').hidden = false;
  $('#sheetBody').scrollTop = 0;
}
function closeSheet() { $('#sheet').hidden = true; $('#sheetBack').hidden = true; }
$('#sheetBack').onclick = closeSheet;

$('#listPick').onclick = () => {
  const pls = Lists.playlists();
  let html = '<div class="sh-title">Liste seç</div>';
  html += '<div class="sh-sec">Listelerim</div>';
  if (pls.length) html += pls.map(p => `<button class="sh-item${state.code === 'pl:' + p.id ? ' on' : ''}" data-code="pl:${p.id}">📋 <span>${esc(p.name)}</span><span class="cnt">${p.count || ''}</span></button>`).join('');
  else html += '<button class="sh-item" data-go="pagePlaylists">＋ <span>Kendi listeni ekle</span></button>';
  html += '<div class="sh-sec">Filmler</div>';
  html += Films.CATEGORIES.map(c => `<button class="sh-item${state.code === c.code ? ' on' : ''}" data-code="${c.code}">${c.icon} <span>${esc(c.name)}</span></button>`).join('');
  html += '<div class="sh-sec">Diziler</div>';
  html += Series.CATEGORIES.filter(c => c.code === 'dizi:turkce' || state.hasSubSeries).map(c => `<button class="sh-item${state.code === c.code ? ' on' : ''}" data-code="${c.code}">${c.icon} <span>${esc(c.name)}</span></button>`).join('');
  html += '<div class="sh-sec">Ülkeler</div>';
  html += COUNTRIES.map(c => `<button class="sh-item${state.code === c.code ? ' on' : ''}" data-code="${c.code}"><b style="width:26px;font-size:.8em;color:var(--muted)">${c.code.toUpperCase()}</b><span>${esc(c.name)}</span></button>`).join('');
  openSheet(html);
  $('#sheetBody').onclick = e => {
    const b = e.target.closest('.sh-item');
    if (!b) return;
    closeSheet();
    if (b.dataset.go) return showPage(b.dataset.go);
    openList(b.dataset.code);
  };
};

function showSchedule(ch) {
  if (ch.film) return showFilm(ch);
  const nn = nowNext(ch);
  let html = `<div class="sh-title">${esc(ch.name)}</div><button class="btn primary wide" id="shPlay">${ch.isSeries ? '▶ Bölümler' : '▶ İzle'}</button>`;
  if (ch.isSeries) html += `<p class="muted small" style="margin:16px 4px">${esc([ch.info, ch.genres.join(', '), ch.about].filter(Boolean).join(' · '))}</p>`;
  else if (ch.episode) html += `<p class="muted small" style="margin:16px 4px">${esc(ch.info)}</p>`;
  else if (ch.film) html += `<p class="muted small" style="margin:16px 4px">${esc([ch.orig, ch.info, ch.genres.join(', ')].filter(Boolean).join(' · '))}</p>`;
  else if (!nn) html += '<p class="muted small" style="margin:16px 4px">Bu kanal için yayın akışı bulunamadı.</p>';
  else {
    const now = Date.now();
    let day = '';
    for (const p of nn.all) {
      if (p.e < now - 3600e3) continue;
      const d = new Date(p.s).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
      if (d !== day) { day = d; html += `<div class="sched-day">${esc(d)}</div>`; }
      const cls = p.e <= now ? ' past' : p.s <= now ? ' cur' : '';
      html += `<div class="sched${cls}"><time>${fmtHM(p.s)}</time><div><div class="t">${esc(p.t)}</div>${p.c ? `<div class="c">${esc(p.c)}</div>` : ''}${p.d && cls === ' cur' ? `<div class="d">${esc(p.d)}</div>` : ''}</div></div>`;
    }
  }
  openSheet(html);
  $('#shPlay').onclick = () => { closeSheet(); if (ch.isSeries) openSeries(ch); else playChannel(ch); };
  const cur = $('#sheetBody .sched.cur');
  if (cur) cur.scrollIntoView({ block: 'center' });
}

// ================= LİSTELERİM =================
const plForm = { type: 'url', fileText: '', fileName: '' };
function plMsg(text, kind = '') { const m = $('#plMsg'); m.textContent = text; m.className = 'small ' + (kind === 'ok' ? 'msg-ok' : kind === 'bad' ? 'msg-bad' : 'muted'); }
document.querySelectorAll('#plTypeSeg button').forEach(b => (b.onclick = () => {
  plForm.type = b.dataset.v;
  document.querySelectorAll('#plTypeSeg button').forEach(x => x.classList.toggle('on', x === b));
  $('#plUrl').hidden = plForm.type !== 'url';
  $('#plFileRow').hidden = plForm.type !== 'file';
  plMsg('');
}));
$('#plFile').onchange = async e => {
  const f = e.target.files[0];
  if (!f) return;
  plForm.fileText = await f.text();
  plForm.fileName = f.name;
  $('#plFileName').textContent = f.name;
  if (!$('#plName').value.trim()) $('#plName').value = f.name.replace(/\.(m3u8?|txt)$/i, '').slice(0, 40);
};
$('#plAdd').onclick = async () => {
  const btn = $('#plAdd');
  if (btn.disabled) return;
  if (plForm.type === 'file' && !plForm.fileText) return plMsg('Bir dosya seçin.', 'bad');
  btn.disabled = true;
  plMsg('Liste kontrol ediliyor…');
  try {
    const item = await Lists.addPlaylist({ name: $('#plName').value, type: plForm.type, url: $('#plUrl').value, fileText: plForm.fileText });
    $('#plName').value = ''; $('#plUrl').value = ''; $('#plFile').value = '';
    plForm.fileText = ''; $('#plFileName').textContent = 'Dosya seçilmedi';
    plMsg(`“${item.name}” eklendi · ${item.count} kanal. Liste seçicide en üstte.`, 'ok');
    renderPlaylists();
    toast(`“${item.name}” açılıyor`, 1500);
    setTimeout(() => { state.code = 'pl:' + item.id; showPage('pageChannels', 'list'); }, 700);
  } catch (e) {
    plMsg(e.message || String(e), 'bad');
  } finally {
    btn.disabled = false;
  }
};

function renderPlaylists() {
  const box = $('#plTable');
  const pls = Lists.playlists();
  if (!pls.length) { box.innerHTML = '<p class="muted small" style="margin:0 4px">Henüz liste eklenmedi.</p>'; return; }
  box.innerHTML = pls.map(p => `<div class="pl-item" data-id="${p.id}">
      <b>${p.type === 'file' ? '📁' : '📋'} ${esc(p.name)}</b>
      <div class="src">${p.count || 0} kanal · ${new Date(p.addedAt).toLocaleDateString('tr-TR')} · ${p.type === 'file' ? 'Dosyadan' : esc(p.src)}</div>
      <div class="pl-actions"><button class="btn" data-a="open">Aç</button><button class="btn" data-a="rename">Ad değiştir</button><button class="btn danger" data-a="del">Sil</button></div>
    </div>`).join('');
  box.onclick = async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const id = b.closest('.pl-item').dataset.id;
    const p = Lists.playlists().find(x => x.id === id);
    if (!p) return;
    if (b.dataset.a === 'open') { state.code = 'pl:' + id; showPage('pageChannels', 'list'); }
    if (b.dataset.a === 'rename') {
      const n = prompt('Yeni ad:', p.name);
      if (n === null) return;
      try { Lists.renamePlaylist(id, n); renderPlaylists(); } catch (err) { toast(err.message); }
    }
    if (b.dataset.a === 'del') {
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Emin misin?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Sil'; } }, 3000); return; }
      await Lists.removePlaylist(id);
      delete state.lists['pl:' + id];
      if (state.code === 'pl:' + id) { state.code = 'tr'; save('lastCode', 'tr'); } if (load('lastTv', 'tr') === 'pl:' + id) save('lastTv', 'tr');
      renderPlaylists();
      toast(`“${p.name}” silindi`);
    }
  };
}

// ================= AYARLAR =================
function renderSettings() {
  const p = prefs();
  document.querySelectorAll('#themeSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === p.theme));
  document.querySelectorAll('#fontSeg button').forEach(b => b.classList.toggle('on', +b.dataset.v === p.font));
  $('#swatches').innerHTML = ACCENTS.map(c => `<button class="swatch${c === p.accent ? ' on' : ''}" style="background:${c}" data-c="${c}" aria-label="Renk"></button>`).join('');
  $('#showLogos').checked = p.logos;
  $('#showNow').checked = p.showNow;
  $('#healthCheck').checked = p.healthCheck;
  $('#healthCheck').closest('label').hidden = !Health.available();
}
document.querySelectorAll('#themeSeg button').forEach(b => (b.onclick = () => setPref({ theme: b.dataset.v })));
document.querySelectorAll('#fontSeg button').forEach(b => (b.onclick = () => setPref({ font: +b.dataset.v })));
$('#swatches').onclick = e => { const s = e.target.closest('.swatch'); if (s) setPref({ accent: s.dataset.c }); };
$('#showLogos').onchange = e => setPref({ logos: e.target.checked });
$('#showNow').onchange = e => { setPref({ showNow: e.target.checked }); refreshNow(); };
$('#healthCheck').onchange = e => { setPref({ healthCheck: e.target.checked }); if (!e.target.checked) { Health.stop(); state.healthRun = null; } };

// Hız testi
const QUAL = [['SD (480p)', 3], ['HD (720p)', 5], ['Full HD (1080p)', 8], ['4K (2160p)', 25]];
const fmtN = v => (v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
let speedRunning = false;
function renderSpeed(r) {
  const box = $('#speedVerdict');
  box.innerHTML = '';
  if (!r) { $('#speedMsg').textContent = 'Henüz test yapılmadı.'; return; }
  $('#gPing').textContent = Math.round(r.ping); $('#gDown').textContent = fmtN(r.download); $('#gUp').textContent = fmtN(r.upload);
  $('#speedBar').style.width = '100%';
  $('#speedMsg').textContent = 'Son test: ' + new Date(r.time).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });
  box.innerHTML = QUAL.map(([n, need]) => {
    const ok = r.download >= need * 1.2, meh = !ok && r.download >= need;
    return `<div class="q-row"><span class="q-dot" style="background:var(--${ok ? 'ok' : meh ? 'warn' : 'bad'})"></span>${n} — ${ok ? 'rahat izlenir' : meh ? 'ara sıra takılabilir' : 'yetersiz'}</div>`;
  }).join('') + (r.ping > 150 ? '<p class="small" style="color:var(--warn)">Gecikme yüksek; kanallar geç açılabilir.</p>' : '');
}
$('#speedStart').onclick = async () => {
  if (speedRunning) return Speed.cancel();
  speedRunning = true;
  $('#speedStart').textContent = 'Durdur';
  $('#speedVerdict').innerHTML = '';
  ['#gPing', '#gDown', '#gUp'].forEach(s => ($(s).textContent = '–'));
  $('#speedMsg').textContent = 'Başlatılıyor…';
  const gauges = document.querySelectorAll('.gauge');
  try {
    const r = await Speed.run(p => {
      const i = { ping: 0, download: 1, upload: 2 }[p.phase];
      gauges.forEach((g, k) => g.classList.toggle('live', k === i));
      if (p.phase === 'ping') $('#gPing').textContent = Math.round(p.value);
      if (p.phase === 'download') $('#gDown').textContent = fmtN(p.value);
      if (p.phase === 'upload') $('#gUp').textContent = fmtN(p.value);
      $('#speedMsg').textContent = { ping: 'Gecikme ölçülüyor…', download: 'İndirme hızı ölçülüyor…', upload: 'Yükleme hızı ölçülüyor…' }[p.phase];
      $('#speedBar').style.width = ((({ ping: 0, download: .15, upload: .65 })[p.phase] + ({ ping: .15, download: .5, upload: .35 })[p.phase] * p.step) * 100) + '%';
    });
    if (r.cancelled) { $('#speedMsg').textContent = 'Test durduruldu.'; $('#speedBar').style.width = '0'; }
    else { save('lastSpeed', r); renderSpeed(r); }
  } catch (e) {
    $('#speedMsg').textContent = e.message;
  } finally {
    speedRunning = false;
    $('#speedStart').textContent = 'Testi başlat';
    gauges.forEach(g => g.classList.remove('live'));
  }
};

// Hakkında
$('#aboutVer').textContent = 'v' + APP_VERSION;
$('#clearCache').onclick = async () => { await Lists.clearCache(); state.lists = {}; state.epg = {}; state.epgInfo = {}; $('#aboutMsg').textContent = 'Önbellek temizlendi.'; };
$('#clearFails').onclick = () => { save('failedStreams', {}); Health.clear(); state.health = {}; $('#aboutMsg').textContent = '“Çalışmıyor” işaretleri sıfırlandı.'; };

// Güncelleme (GitHub APK sürümü)
async function checkUpdate(manual) {
  if (!Update.enabled) return;
  if (manual) $('#updMsg').textContent = 'Yeni sürüm aranıyor…';
  try {
    const r = await Update.check();
    if (r.state === 'available') {
      $('#updMsg').textContent = `Yeni sürüm v${r.version} var.`;
      const bn = $('#banner');
      bn.innerHTML = `<span>🎉 BGTV v${esc(r.version)} çıktı</span><button id="bnGet">İndir</button><button id="bnLater">Sonra</button>`;
      bn.hidden = false;
      $('#bnGet').onclick = () => openUrl(r.url);
      $('#bnLater').onclick = () => (bn.hidden = true);
    } else if (manual) $('#updMsg').textContent = `En güncel sürümü kullanıyorsunuz (v${APP_VERSION}).`;
  } catch (e) {
    if (manual) $('#updMsg').textContent = 'Denetlenemedi: ' + e.message;
  }
}
function openUrl(url) {
  const B = plugin('Browser');
  if (B) B.open({ url }).catch(() => window.open(url, '_blank'));
  else window.open(url, '_blank');
}
$('#updateBox').hidden = !Update.enabled;
$('#updCheck').onclick = () => checkUpdate(true);

// ================= GERİ TUŞU (Android) =================
const AppP = plugin('App');
if (AppP) {
  AppP.addListener('backButton', () => {
    if (Login.isOpen()) return AppP.exitApp();
    if (document.querySelector('.webplayer')) return window.dispatchEvent(new Event('tivibul-back'));
    if (!$('#sheet').hidden) return closeSheet();
    if (Series.isEpisodesCode(state.code) && $('#pageChannels').classList.contains('active')) return openList(state.seriesParent || 'dizi:turkce');
    if (!$('#pageChannels').classList.contains('active') || state.mode !== 'list') return showPage('pageChannels', 'list');
    AppP.exitApp();
  });
  AppP.addListener('resume', () => { refreshNow(); });
}

// ================= BAŞLANGIÇ =================
applyLook();
Login.init();
renderSpeed(load('lastSpeed', null));
if (!(state.code === 'fav' || COUNTRIES.some(c => c.code === state.code) || Lists.playlists().some(p => 'pl:' + p.id === state.code))) state.code = 'tr';
if (Home.wide.matches) showPage('pageHome');
else showPage('pageChannels', 'list');
plugin('SplashScreen')?.hide().catch(() => {});
setTimeout(() => checkUpdate(false), 5000);
window.__tivibul = { state, prefs, isNative, platform };

// PWA: çevrimdışı açılış için service worker (yalnızca tarayıcıda; uygulama/Expo içinde gerek yok)
if (platform === 'web' && 'serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
