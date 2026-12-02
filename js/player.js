// Oynatma: telefonda yerel tam ekran oynatıcı (Android: Media3/ExoPlayer,
// iOS: AVPlayer) kullanılır; böylece yayın sunucularının tarayıcı kısıtları
// (CORS) sorun olmaz. Tarayıcıda (geliştirme) hls.js ile sayfa içi oynatıcı açılır.

import { plugin } from './net.js';

// streams: [{url, headers}] — sırayla denenir.
// Sonuç: { ok: true, index } ya da { ok: false, failed: [url…] }
// nav: önceki / sonraki kanal düğmeleri gösterilir; basılırsa sonuçta jump: -1 / 1 döner
// navNames: { prev, next } düğmelerin altında yazan kanal adları
export async function play({ title, subtitle, streams, nav = false, navNames = {} }) {
  const P = plugin('TiviPlayer');
  if (P && P.play) return P.play({ title, subtitle: subtitle || '', streams, nav, prevName: navNames.prev || '', nextName: navNames.next || '' });
  return webPlay({ title, subtitle, streams, nav, navNames });
}

// Önceki / sonraki ikonları (Material "skip previous / next")
export const NAV_ICON = {
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h2.2v12H6zM9.6 12 18 18V6z"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.8 6H18v12h-2.2zM6 18l8.4-6L6 6z"/></svg>'
};

// Önceki / sonraki kanal düğmeleri: video oynarken gizli; ekrana bir kez dokununca/tıklayınca çıkar,
// 2 sn sonra kendiliğinden kaybolur. Açıkken boş bir yere dokunmak düğmeleri hemen gizler.
// Dokunuş videoyu durdurmaz: videonun üstünde şeffaf bir katman dokunuşu alır, alttaki kontrol çubuğu açık kalır.
export function addNav(box, onJump, names = {}) {
  const mk = (dir, label, name) => {
    const b = document.createElement('button');
    b.className = 'wp-nav ' + (dir < 0 ? 'prev' : 'next');
    b.setAttribute('aria-label', label + (name ? ': ' + name : ''));
    b.innerHTML = `<span class="ic">${NAV_ICON[dir < 0 ? 'prev' : 'next']}</span><span class="nm"></span>`;
    b.querySelector('.nm').textContent = name || label;
    b.addEventListener('pointerdown', e => e.stopPropagation());
    b.onclick = e => { e.stopPropagation(); onJump(dir); };
    box.appendChild(b);
  };
  mk(-1, 'Önceki kanal', names.prev);
  mk(1, 'Sonraki kanal', names.next);
  let t;
  const hide = () => { clearTimeout(t); box.classList.remove('nav-on'); };
  const show = () => { box.classList.add('nav-on'); clearTimeout(t); t = setTimeout(hide, 2000); };
  const toggle = () => (box.classList.contains('nav-on') ? hide() : show());
  // Görünmez kenar şeritleri: YouTube oynatıcısı gibi dokunuşu kendisi alan içeriklerde de düğmeler çağrılabilsin
  for (const side of ['left', 'right']) {
    const z = document.createElement('div');
    z.className = 'wp-zone ' + side;
    z.addEventListener('pointerdown', e => { e.stopPropagation(); toggle(); });
    box.appendChild(z);
  }
  // Video üstündeki dokunma katmanı: tarayıcının "videoya tıklayınca durdur" davranışını engeller
  if (box.querySelector('video')) {
    const tap = document.createElement('div');
    tap.className = 'wp-tap';
    box.appendChild(tap);
  }
  box.addEventListener('pointerdown', e => { if (!e.target.closest('.wp-close')) toggle(); });
}

// ---------- tarayıcı yedeği ----------
function webPlay({ title, subtitle, streams, nav, navNames }) {
  return new Promise(resolve => {
    const box = document.createElement('div');
    box.className = 'webplayer';
    box.innerHTML = `<div class="wp-top"><button class="wp-close" aria-label="Kapat">✕</button>
      <div><b></b><small></small></div></div><video controls autoplay playsinline></video><div class="wp-msg"></div>`;
    box.querySelector('b').textContent = title;
    box.querySelector('small').textContent = subtitle || '';
    document.body.appendChild(box);
    const video = box.querySelector('video');
    const msg = box.querySelector('.wp-msg');
    let hls = null, idx = -1, played = false, timer = null;
    const failed = [];
    const cleanup = res => { clearTimeout(timer); if (hls) hls.destroy(); box.remove(); resolve(res); };
    box.querySelector('.wp-close').onclick = () => cleanup(played ? { ok: true, index: idx } : { ok: false, failed, closed: true });
    if (nav) addNav(box, dir => cleanup({ ok: played, index: Math.max(0, idx), failed, jump: dir }), navNames);
    const next = () => {
      if (hls) { hls.destroy(); hls = null; }
      if (idx >= 0 && !played) failed.push(streams[idx].url);
      idx++;
      if (idx >= streams.length) return cleanup({ ok: false, failed });
      msg.textContent = `Açılıyor… (kaynak ${idx + 1}/${streams.length})`;
      clearTimeout(timer);
      timer = setTimeout(next, 40000); // bazı sunucular yayın listesini 10+ sn geç veriyor
      const url = streams[idx].url;
      // iPhone/Safari: tarayıcının kendi HLS oynatıcısı (CORS kısıtı yok, pil dostu)
      const nativeHls = !!video.canPlayType('application/vnd.apple.mpegurl');
      if (location.protocol === 'https:' && url.startsWith('http:')) { next(); return; } // güvenli sayfada http yayın açılamaz
      if (!nativeHls && window.Hls && Hls.isSupported() && !/\.(mp4|webm)(\?|$)/i.test(url)) {
        hls = new Hls({ manifestLoadingTimeOut: 30000, manifestLoadingMaxRetry: 3, levelLoadingTimeOut: 30000, levelLoadingMaxRetry: 6, fragLoadingTimeOut: 30000, fragLoadingMaxRetry: 6 });
        hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal && !played) next(); });
        hls.loadSource(url);
        hls.attachMedia(video);
      } else {
        video.src = url;
        video.onerror = () => { if (!played) next(); };
      }
      video.play().catch(() => {});
    };
    video.addEventListener('playing', () => { played = true; clearTimeout(timer); msg.textContent = ''; });
    next();
  });
}
