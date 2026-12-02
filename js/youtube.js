// YouTube canlı yayınları: kanalın o anki canlı videosunu bulur ve resmi
// gömülü oynatıcıda açar (yayın adresi YouTube'dan çıkarılmaz).
import { getText, canBypassCors, expoCall } from './net.js';
import { addNav } from './player.js';

export const isYouTube = url => /(^|\.)youtube\.com\/|youtu\.be\//.test(url || '');

export async function resolve(url) {
  const w = /[?&]v=([\w-]{11})/.exec(url) || /youtu\.be\/([\w-]{11})/.exec(url);
  if (w) return { live: true, videoId: w[1] };
  const m = /youtube\.com\/(channel\/UC[\w-]{22}|@[\w.-]+)/.exec(url);
  if (!m) return { live: false };
  // Saf web/PWA: youtube.com sayfası okunamıyor; YouTube'un "kanalın canlı yayını" gömme adresi kullanılır
  if (!canBypassCors) {
    const cid = /channel\/(UC[\w-]{22})/.exec(url);
    return cid ? { live: true, videoId: 'live_stream?channel=' + cid[1], unknown: true } : { live: false };
  }
  // Expo: sayfa Expo tarafında okunur, buraya yalnızca sonuç gelir (1,4 MB'lık sayfa WebView'ı kilitliyordu)
  if (expoCall) {
    try { const r = await expoCall('ytlive', { path: m[1] }, 20000); return { live: !!r.live, videoId: r.videoId || null }; }
    catch { return { live: false, error: true }; }
  }
  try {
    // youtube.com tarayıcı isteklerine (CORS) izin vermiyor: yerel ağ katmanı kullanılır
    const html = await getText(`https://www.youtube.com/${m[1]}/live`, { preferNative: true, timeout: 15000 });
    const vid = (html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/) || [])[1];
    const live = /"isLiveNow":true|"isLive":true/.test(html) && !/"isUpcoming":true/.test(html);
    return { live: !!(vid && live), videoId: vid || null };
  } catch {
    return { live: false, error: true };
  }
}

// Tam ekran gömülü oynatıcı; kapatılınca çözülür
// cc: ayrı Türkçe altyazı dosyası olan filmlerde altyazıyı açar
// nav: canlı kanallarda ⏮ / ⏭ düğmeleri; basılırsa sonuçta jump: -1 / 1 döner
export function play({ title, subtitle, videoId, cc = false, nav = false, navNames = {} }) {
  return new Promise(resolveDone => {
    const box = document.createElement('div');
    box.className = 'webplayer yt';
    box.innerHTML = `<div class="wp-top"><button class="wp-close" aria-label="Kapat">✕</button>
      <div><b></b><small></small></div></div>
      <iframe allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen
        referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    box.querySelector('b').textContent = title;
    box.querySelector('small').textContent = subtitle || 'YouTube canlı yayını';
    const sep = videoId.includes('?') ? '&' : '?';
    const frame = box.querySelector('iframe');
    frame.src = `https://www.youtube.com/embed/${videoId}${sep}autoplay=1&rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}${cc ? '&cc_load_policy=1&cc_lang_pref=tr&hl=tr' : ''}`;
    document.body.appendChild(box);
    const close = (jump = 0) => {
      box.remove();
      window.removeEventListener('tivibul-back', onBack);
      window.removeEventListener('message', onMsg);
      resolveDone({ ok: true, index: 0, jump });
    };
    const onBack = () => close();
    box.querySelector('.wp-close').onclick = () => close();
    // Canlı kanallar: dokunuş videoyu durdurmasın, önceki / sonraki düğmelerini göstersin.
    // Dokunma katmanı yalnızca video oynarken açık; durunca kalkar ki YouTube'un oynat düğmesine basılabilsin.
    let tap = null;
    if (nav) {
      tap = addNav(box, dir => close(dir), navNames).tap;
      tap.hidden = true;
    }
    // YouTube oynatıcısıyla konuşma (iframe API protokolü): "dinliyorum" mesajı, oynatıcı
    // yanıt verene kadar tekrar gönderilir; yanıt hiç gelmezse katman 6 sn sonra yine açılır.
    let heard = false, pings = 0;
    const onMsg = e => {
      if (!/youtube(-nocookie)?\.com$/.test(new URL(e.origin || 'http://x').hostname) || !tap) return;
      let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
      if (!d || !d.event) return;
      heard = true;
      const st = d.event === 'onStateChange' ? d.info : d.event === 'infoDelivery' && d.info ? d.info.playerState : undefined;
      if (typeof st === 'number') tap.hidden = !(st === 1 || st === 3); // 1: oynuyor, 3: arabellek
    };
    window.addEventListener('message', onMsg);
    const ping = () => {
      if (heard || !box.isConnected || ++pings > 40) { if (!heard && tap && box.isConnected) tap.hidden = false; return; }
      try { frame.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); } catch {}
      setTimeout(ping, 150);
    };
    if (tap) frame.addEventListener('load', ping);
    // Android geri tuşu
    window.addEventListener('tivibul-back', onBack);
  });
}
