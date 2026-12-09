// Geniş ekran (bilgisayar / TV) ana sayfası: öne çıkan yayın, "şu an yayında" rafı, film ve tür rafları.
// Veriyi ve oynatmayı app.js verir; bu dosya yalnızca çizer.
const MAX = 20;
export const wide = matchMedia('(min-width: 900px)');

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

// Logo / afiş; yüklenemezse adın ilk harfleri görünür
function picture(item, cls) {
  const box = el('span', cls);
  const ph = () => el('span', 'hm-ph', item.name.slice(0, 3).toLocaleUpperCase('tr'));
  if (!item.logo) { box.appendChild(ph()); return box; }
  const img = el('img', item.film ? '' : 'ch-logo');
  img.alt = '';
  img.loading = 'lazy';
  img.referrerPolicy = 'no-referrer';
  img.onerror = () => img.replaceWith(ph());
  img.src = item.logo;
  box.appendChild(img);
  return box;
}

const progress = cur => {
  const bar = el('span', 'ch-bar');
  const i = el('i');
  i.style.width = Math.max(0, Math.min(100, ((Date.now() - cur.s) / (cur.e - cur.s)) * 100)).toFixed(0) + '%';
  bar.appendChild(i);
  return bar;
};

function card(item, cur, onClick) {
  const b = el('button', 'hm-card' + (item.film ? ' film' : ''));
  b.type = 'button';
  b.title = item.name;
  b.appendChild(picture(item, 'hm-pic'));
  b.appendChild(el('span', 'hm-name', item.name));
  const sub = item.film ? item.info : cur && cur.t;
  if (sub) b.appendChild(el('span', 'hm-sub', sub));
  if (cur) b.appendChild(progress(cur));
  b.onclick = onClick;
  return b;
}

function shelf(title, cards, onAll) {
  const s = el('section', 'hm-shelf');
  const head = el('div', 'hm-head');
  head.appendChild(el('h2', '', title));
  const row = el('div', 'hm-row');
  const arrow = (dir, label, text) => {
    const b = el('button', 'hm-arrow', text);
    b.type = 'button';
    b.setAttribute('aria-label', `${title}: ${label}`);
    b.onclick = () => row.scrollBy({ left: dir * row.clientWidth * 0.85, behavior: 'smooth' });
    return b;
  };
  if (onAll) {
    const a = el('button', 'hm-all', 'Tümünü gör');
    a.type = 'button';
    a.onclick = onAll;
    head.appendChild(a);
  }
  head.append(arrow(-1, 'geri', '‹'), arrow(1, 'ileri', '›'));
  row.dataset.key = title;
  row.append(...cards);
  s.append(head, row);
  return s;
}

// data: { channels, films, message }  api: { nowNext, groupLabel, fmtHM, play, schedule, allChannels, allFilms }
export function render(root, data, api) {
  const scroll = {};
  root.querySelectorAll('.hm-row').forEach(r => (scroll[r.dataset.key] = r.scrollLeft));
  const focused = root.contains(document.activeElement) ? document.activeElement.title : '';
  const wrap = el('div', 'hm');
  const { channels, films } = data;
  const curOf = c => api.nowNext(c)?.cur || null;
  // Yayın akışı olan kanallar öne alınır
  const live = [...channels.filter(curOf), ...channels.filter(c => !curOf(c))];

  if (live.length) {
    const c = live[0], cur = curOf(c);
    const hero = el('section', 'hm-hero');
    const text = el('div', 'hm-hero-text');
    text.appendChild(el('span', 'hm-kicker', 'CANLI TV'));
    text.appendChild(el('h1', '', cur ? cur.t : c.name));
    if (cur) text.appendChild(el('p', 'muted', `${c.name} · ${api.fmtHM(cur.s)}–${api.fmtHM(cur.e)}`));
    const row = el('div', 'row');
    const watch = el('button', 'btn primary', '▶ Hemen izle');
    watch.type = 'button';
    watch.onclick = () => api.play(c, live);
    const sched = el('button', 'btn', 'Yayın akışı');
    sched.type = 'button';
    sched.onclick = () => api.schedule(c, live);
    row.append(watch, sched);
    text.appendChild(row);
    hero.append(text, picture(c, 'hm-hero-pic'));
    wrap.appendChild(hero);
  } else wrap.appendChild(el('p', 'muted hm-msg', data.message));

  const chShelf = (title, list, group) => {
    if (!list.length) return;
    wrap.appendChild(shelf(title, list.slice(0, MAX).map(c => card(c, curOf(c), () => api.play(c, list))), () => api.allChannels(group)));
  };
  chShelf(live.some(curOf) ? 'Şu an yayında' : 'Canlı kanallar', live, 'Tümü');
  // Yönetim sayfasından eklenenler en üstte
  const added = films.filter(f => f.added).sort((a, b) => b.added - a.added);
  if (added.length) wrap.appendChild(shelf('Son eklenenler', added.slice(0, MAX).map(f => card(f, null, () => api.play(f, added)))));
  // 2012 ve sonrası, en yeni başta
  const fresh = films.filter(f => f.year >= 2012).sort((a, b) => b.year - a.year || a.name.localeCompare(b.name, 'tr'));
  if (fresh.length) wrap.appendChild(shelf('Yeni filmler (2012+)', fresh.map(f => card(f, null, () => api.play(f, fresh)))));
  if (films.length) wrap.appendChild(shelf('Filmler', films.slice(0, MAX).map(f => card(f, null, () => api.play(f, films))), api.allFilms));
  for (const g of ['Haber', 'Spor', 'Belgesel', 'Çocuk']) chShelf(g, channels.filter(c => api.groupLabel(c.group) === g), g);

  root.replaceChildren(wrap);
  wrap.querySelectorAll('.hm-row').forEach(r => (r.scrollLeft = scroll[r.dataset.key] || 0));
  if (focused) [...wrap.querySelectorAll('.hm-card')].find(b => b.title === focused)?.focus({ preventScroll: true });
}
