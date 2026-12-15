// Kumanda (Android TV D-pad) ve klavye ok tuşlarıyla gezinme.
// Ok tuşu: o yöndeki en yakın seçilebilir öğeye geçer. OK/Enter: seçili öğeye tıklar.
// İlk ok tuşuna basılınca body'ye "kumanda" sınıfı eklenir; seçili öğe belirgin bir çerçeveyle görünür.
// Dokunmatik telefonda ok tuşu olmadığı için hiçbir şey değişmez.

const SELECTABLE = [
  'button', 'a[href]', 'input', 'select', 'textarea', 'summary', '[tabindex]:not([tabindex="-1"])',
  '#channelList li:not(.empty)', '.hm-card', '.swatch'
].join(',');

const DIRS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

// Açık katman varsa gezinme onun içinde kalır (giriş ekranı, alt sayfa, oynatıcı)
function layer() {
  for (const sel of ['.webplayer', '#sheet', '#login']) {
    const el = document.querySelector(sel);
    if (el && !el.hidden && el.getClientRects().length) return el;
  }
  return document.body;
}

function visible(el) {
  if (el.disabled || el.closest('[hidden]')) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const s = getComputedStyle(el);
  return s.visibility !== 'hidden' && s.display !== 'none';
}

function candidates() {
  return [...layer().querySelectorAll(SELECTABLE)].filter(visible);
}

function center(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

// Yöndeki en yakın öğe: ana eksendeki uzaklık + yan eksendeki kaymanın cezası
function nearest(from, [dx, dy]) {
  const a = from.getBoundingClientRect(), ca = center(a);
  let best = null, bestScore = Infinity;
  for (const el of candidates()) {
    if (el === from || el.contains(from)) continue;
    const b = el.getBoundingClientRect(), cb = center(b);
    // Öğe gerçekten o yönde mi: satırın içindeki düğmeler (ⓘ, ☆) için merkeze, ötekiler için kenarlara bakılır
    const inner = from.contains(el);
    // Başka bir satırın içindeki düğmelere (ⓘ, ☆) yukarı/aşağı gidilmez: önce satırın kendisi seçilir
    if (dy && !inner) { const row = el.parentElement?.closest(SELECTABLE); if (row && !row.contains(from)) continue; }
    const ahead = inner
      ? (dx > 0 ? cb.x > ca.x : dx < 0 ? cb.x < ca.x : dy > 0 ? cb.y > ca.y : cb.y < ca.y)
      : (dx > 0 ? b.left >= a.right - 4 : dx < 0 ? b.right <= a.left + 4 : dy > 0 ? b.top >= a.bottom - 4 : b.bottom <= a.top + 4);
    if (!ahead) continue;
    const main = dx ? Math.abs(cb.x - ca.x) : Math.abs(cb.y - ca.y);
    // Yan eksende örtüşüyorsa ceza yok
    const overlap = dx ? Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) : Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const side = overlap > 0 ? 0 : (dx ? Math.abs(cb.y - ca.y) : Math.abs(cb.x - ca.x));
    // Örtüşenler arasında hizası en yakın olan (satırdan aşağı inince alttaki satırın kendisi, içindeki düğme değil)
    const align = dx ? Math.abs(cb.y - ca.y) : Math.abs(cb.x - ca.x);
    const score = main + side * 3 + align * 0.3;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  return best;
}

function focus(el) {
  if (!el) return false;
  if (!el.matches('button, a[href], input, select, textarea, summary') && !el.hasAttribute('tabindex')) el.tabIndex = 0;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  return true;
}

// Metin kutusunda sağ/sol imleci oynatır; kutunun ucundaysa çıkılır
function textKeepsKey(el, key) {
  if (!el.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]), textarea')) return false;
  if (key === 'ArrowUp' || key === 'ArrowDown') return el.tagName === 'TEXTAREA';
  try {
    if (el.selectionStart !== el.selectionEnd) return true;
    return key === 'ArrowLeft' ? el.selectionStart > 0 : el.selectionEnd < el.value.length;
  } catch { return false; } // seçim desteklemeyen tür
}

document.addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const cur = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  const dir = DIRS[e.key];
  if (dir) {
    document.body.classList.add('kumanda');
    if (cur && textKeepsKey(cur, e.key)) return;
    // Hiçbir şey seçili değilse ya da seçili öğe katmanın dışındaysa: katmanın ilk öğesi
    if (!cur || !layer().contains(cur) || !visible(cur)) {
      // Pencere/oynatıcı kapanınca kalınan yere dön; yoksa katmanın ilk öğesi
      const back = last && last.isConnected && layer().contains(last) && visible(last) ? last : candidates()[0];
      if (focus(back)) e.preventDefault();
      return;
    }
    // Satır içindeki düğmeden sola/yukarı/aşağı çıkınca, gidilecek yer satırın dışındaysa önce satırın kendisine dön
    let next = nearest(cur, dir);
    const row = cur.parentElement?.closest(SELECTABLE);
    if (row && e.key === 'ArrowLeft' && (!next || !row.contains(next))) next = row;
    if (focus(next)) e.preventDefault();
    return;
  }
  // OK/Enter: düğme olmayan seçili öğeye (kanal satırı, kart) tıklar
  if ((e.key === 'Enter' || e.key === ' ' && cur && !cur.matches('input, textarea')) && cur &&
      !cur.matches('button, a[href], input, select, textarea, summary')) {
    e.preventDefault();
    cur.click();
  }
}, true);

// Ana ekranda en son seçilen öğe (açılan pencere kapanınca oraya dönülür)
let last = null;
document.addEventListener('focusin', e => { if (layer() === document.body) last = e.target; });

// Fare/dokunma kullanılınca çerçeve kalkar
document.addEventListener('pointerdown', () => document.body.classList.remove('kumanda'), true);
