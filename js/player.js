// Oynatma: telefonda yerel tam ekran oynatıcı (Android: Media3/ExoPlayer,
// iOS: AVPlayer) kullanılır; böylece yayın sunucularının tarayıcı kısıtları
// (CORS) sorun olmaz. Tarayıcıda (geliştirme) hls.js ile sayfa içi oynatıcı açılır.

import { plugin } from './net.js';

// streams: [{url, headers}] — sırayla denenir.
// Sonuç: { ok: true, index } ya da { ok: false, failed: [url…] }
// nav: ⏮ / ⏭ düğmeleri gösterilir; basılırsa sonuçta jump: -1 / 1 döner
export async function play({ title, subtitle, streams, nav = false }) {
  const P = plugin('TiviPlayer');
  if (P && P.play) return P.play({ title, subtitle: subtitle || '', streams, nav });
  return webPlay({ title, subtitle, streams, nav });
}

// Önceki / sonraki kanal düğmeleri: ekrana dokununca görünür, 3,5 sn sonra kaybolur
export function addNav(box, onJump) {
  const mk = (dir, icon, label) => {
    const b = document.createElement('button');
    b.className = 'wp-nav ' + (dir < 0 ? 'prev' : 'next');
    b.textContent = icon;
    b.setAttribute('aria-label', label);
    b.onclick = e => { e.stopPropagation(); onJump(dir); };
    box.appendChild(b);
  };
  mk(-1, '⏮', 'Önceki kanal');
  mk(1, '⏭', 'Sonraki kanal');
  let t;
  const show = () => { box.classList.add('nav-on'); clearTimeout(t); t = setTimeout(() => box.classList.remove('nav-on'), 3500); };
  // Görünmez kenar şeritleri: YouTube oynatıcısı gibi dokunuşu kendisi alan içeriklerde de düğmeler çağrılabilsin
  for (const side of ['left', 'right']) {
    const z = document.createElement('div');
    z.className = 'wp-zone ' + side;
    z.addEventListener('pointerdown', e => { e.stopPropagation(); show(); });
    box.appendChild(z);
  }
  box.addEventListener('pointerdown', show);
  box.addEventListener('mousemove', show);
  show();
}

// ---------- tarayıcı yedeği ----------
function webPlay({ title, subtitle, streams, nav }) {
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
    if (nav) addNav(box, dir => cleanup({ ok: played, index: Math.max(0, idx), failed, jump: dir }));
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
