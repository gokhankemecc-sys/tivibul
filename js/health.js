// Kanal sağlık kontrolü: yayın adreslerini telefonun yerel ağ katmanıyla
// (TiviPlayer.probe) yoklar. Sonuçlar 2 saat saklanır.

import { plugin } from './net.js';
import { load, save } from './store.js';
import { isYouTube, resolve } from './youtube.js';

const TTL_MS = 2 * 3600e3;
const BATCH = 16;
let runToken = 0;

export const available = () => !!plugin('TiviPlayer');

function cache() {
  const c = load('health', {});
  const now = Date.now();
  for (const k of Object.keys(c)) if (now - c[k].t > TTL_MS) delete c[k];
  return c;
}

// onResult(id, ok) her kanal için; onDone({total, ok}) bitince
export async function checkList(channels, onResult, onDone) {
  const P = plugin('TiviPlayer');
  if (!P) return;
  const token = ++runToken;
  const c = cache();
  const status = new Map();
  let okCount = 0;
  const finish = (ch, ok) => { status.set(ch.id, ok); if (ok) okCount++; onResult(ch.id, ok); };

  // Önbellekte sonucu olanları hemen bildir
  let pending = [];
  for (const ch of channels) {
    const hit = ch.streams.slice(0, 3).map(s => c[s.url]).filter(Boolean);
    if (hit.some(h => h.ok)) finish(ch, true);
    else if (hit.length >= Math.min(3, ch.streams.length)) finish(ch, false);
    else pending.push(ch);
  }

  // En fazla 3 tur: her turda kanalın sıradaki adresi denenir
  for (let round = 0; round < 3 && pending.length && token === runToken; round++) {
    const next = [];
    for (let i = 0; i < pending.length && token === runToken; i += BATCH) {
      const part = pending.slice(i, i + BATCH);
      const items = part.map(ch => ch.streams[round]).map(s => ({ url: s.url, headers: s.headers || {} }));
      // YouTube adresleri kanal sayfasından, diğerleri yerel yoklamayla kontrol edilir
      const res = new Array(items.length).fill(false);
      const direct = items.map((it, j) => [it, j]).filter(([it]) => !isYouTube(it.url));
      const yt = items.map((it, j) => [it, j]).filter(([it]) => isYouTube(it.url));
      await Promise.all([
        direct.length ? P.probe({ items: direct.map(([it]) => it), timeout: 15000 })
          .then(r => (r.results || []).forEach((ok, k) => (res[direct[k][1]] = !!ok))).catch(() => {}) : null,
        ...yt.map(([it, j]) => resolve(it.url).then(r => (res[j] = !!r.live)))
      ]);
      if (token !== runToken) return;
      part.forEach((ch, j) => {
        const ok = !!res[j];
        c[items[j].url] = { ok, t: Date.now() };
        if (ok) finish(ch, true);
        else if (ch.streams[round + 1]) next.push(ch);
        else finish(ch, false);
      });
      save('health', c);
    }
    pending = next;
  }
  pending.forEach(ch => finish(ch, false));
  if (token === runToken) onDone({ total: channels.length, ok: okCount });
}

export function stop() { runToken++; }
export function clear() { save('health', {}); }
