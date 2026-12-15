// TiviBul PWA service worker: uygulama dosyalarını önbelleğe alır, internet yokken de açılır.
// Uygulama dosyaları için önce ağ, olmazsa önbellek kullanılır (yeni sürüm hemen gelsin diye).
// Kanal listeleri, yayınlar ve başka sitelerin istekleri önbelleğe alınmaz.
const CACHE = 'tivibul-v25';
const SHELL = [
  './', 'index.html', 'app.css', 'manifest.webmanifest', 'vendor/hls.min.js',
  'js/app.js', 'js/config.js', 'js/epg.js', 'js/films.js', 'js/series.js', 'js/health.js', 'js/home.js', 'js/lists.js', 'js/login.js', 'js/m3u.js', 'js/net.js',
  'js/player.js', 'js/sources.js', 'js/speedtest.js', 'js/store.js', 'js/update.js', 'js/youtube.js', 'js/tv.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});
