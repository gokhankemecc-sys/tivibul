// Ağ katmanı. Uygulama üç ortamda çalışır:
//  1) Capacitor (Android/iOS uygulaması): CORS izni olmayan adresler telefonun HTTP katmanıyla çekilir.
//  2) Expo / React Native WebView içinde: aynı işi "köprü" (postMessage) üzerinden RN tarafı yapar.
//  3) Saf web / PWA: yalnızca tarayıcı fetch'i; CORS izni olmayan kaynaklar (rehber vb.) kullanılamaz.

const Cap = window.Capacitor;
export const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
const RN = window.ReactNativeWebView || null;
export const isExpo = !!RN;
export const platform = isNative && Cap.getPlatform ? Cap.getPlatform() : isExpo ? 'expo' : 'web';
const CapHttp = isNative ? Cap.Plugins.CapacitorHttp : null;

// ---------- Expo köprüsü ----------
let seq = 0;
const waiting = new Map();
window.__tivibulBridge = msg => {
  const p = waiting.get(msg.id);
  if (!p) return;
  waiting.delete(msg.id);
  if (msg.error) p.reject(new Error(msg.error)); else p.resolve(msg);
};
function bridgeCall(type, payload, timeout) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject });
    RN.postMessage(JSON.stringify({ id, type, ...payload }));
    setTimeout(() => { if (waiting.delete(id)) reject(new Error('zaman aşımı')); }, timeout + 5000);
  });
}

// Expo tarafında yapılan ağır işler (YouTube canlı kontrolü, yayın akışı): sayfaya yalnızca küçük sonuç gelir
export const expoCall = RN ? (type, payload, timeout = 60000) => bridgeCall(type, payload, timeout) : null;

// Yerel HTTP katmanı var mı? (Capacitor ya da Expo köprüsü)
const hasNativeHttp = !!(CapHttp || RN);
// Windows uygulaması (Electron, webSecurity kapalı): tarayıcı fetch'i CORS'a takılmaz
export const isDesktop = /\bElectron\//.test(navigator.userAgent);

// Yerel eklentiler: Capacitor'da gerçek eklenti; Expo'da yalnızca yayın yoklaması köprüden
export const plugin = name => {
  if (isNative) return Cap.Plugins[name] || null;
  if (RN && name === 'TiviPlayer') return { probe: ({ items, timeout }) => bridgeCall('probe', { items, timeout }, 60000) };
  return null;
};

const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';

async function viaFetch(url, timeout, as) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return as === 'bytes' ? new Uint8Array(await res.arrayBuffer()) : await res.text();
  } finally {
    clearTimeout(t);
  }
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function viaNative(url, timeout, as) {
  if (RN) {
    const r = await bridgeCall('fetch', { url, responseType: as === 'bytes' ? 'base64' : 'text', timeout }, timeout);
    if (r.status >= 400) throw new Error('HTTP ' + r.status);
    return as === 'bytes' ? b64ToBytes(r.data) : r.data;
  }
  const r = await CapHttp.request({
    url, method: 'GET', headers: { 'User-Agent': UA },
    connectTimeout: timeout, readTimeout: timeout,
    responseType: as === 'bytes' ? 'arraybuffer' : 'text'
  });
  if (r.status >= 400) throw new Error('HTTP ' + r.status);
  if (as === 'bytes') {
    if (typeof r.data !== 'string') throw new Error('Beklenmeyen yanıt');
    return b64ToBytes(r.data);
  }
  return typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
}

// preferNative: CORS izni olmadığı bilinen adresler için doğrudan yerel katman
export async function getText(url, { timeout = 20000, preferNative = false } = {}) {
  if (preferNative && hasNativeHttp) return viaNative(url, timeout, 'text');
  try {
    return await viaFetch(url, timeout, 'text');
  } catch (e) {
    if (!hasNativeHttp || /^HTTP 4/.test(e.message)) throw e;
    return viaNative(url, timeout, 'text');
  }
}

export async function getBytes(url, { timeout = 60000, preferNative = false } = {}) {
  if (preferNative && hasNativeHttp) return viaNative(url, timeout, 'bytes');
  try {
    return await viaFetch(url, timeout, 'bytes');
  } catch (e) {
    if (!hasNativeHttp || /^HTTP 4/.test(e.message)) throw e;
    return viaNative(url, timeout, 'bytes');
  }
}

export const canBypassCors = hasNativeHttp || isDesktop;
