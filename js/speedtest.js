// İnternet hız testi (speed.cloudflare.com). Masaüstü sürümle aynı yöntem.
const BASE = 'https://speed.cloudflare.com';
const DOWN_S = 8, UP_S = 6;
const now = () => performance.now();
const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const mbps = (bytes, ms) => (bytes * 8) / (ms / 1000) / 1e6;
let ctrl = null;

export async function run(progress) {
  if (ctrl) ctrl.abort();
  ctrl = new AbortController();
  const { signal } = ctrl;
  try {
    const times = [];
    for (let i = 0; i < 8; i++) {
      const t = now();
      await (await fetch(`${BASE}/__down?bytes=0&r=${Math.random()}`, { signal, cache: 'no-store' })).arrayBuffer();
      times.push(now() - t);
      progress({ phase: 'ping', value: median(times), step: (i + 1) / 8 });
    }
    times.shift();
    const ping = median(times);
    const jitter = times.reduce((a, t) => a + Math.abs(t - ping), 0) / times.length;

    let bytes = 0;
    let start = now();
    let end = start + DOWN_S * 1000;
    const down = async () => {
      while (now() < end && !signal.aborted) {
        const r = await fetch(`${BASE}/__down?bytes=25000000&r=${Math.random()}`, { signal, cache: 'no-store' });
        const rd = r.body.getReader();
        while (true) {
          const { done, value } = await rd.read();
          if (done) break;
          bytes += value.length;
          if (now() >= end) { rd.cancel().catch(() => {}); break; }
        }
      }
    };
    let tick = setInterval(() => progress({ phase: 'download', value: mbps(bytes, now() - start), step: Math.min(1, (now() - start) / (DOWN_S * 1000)) }), 250);
    try { await Promise.all([down(), down(), down(), down()]); } finally { clearInterval(tick); }
    const download = mbps(bytes, now() - start);

    const chunk = new Uint8Array(1024 * 1024);
    bytes = 0; start = now(); end = start + UP_S * 1000;
    const up = async () => {
      while (now() < end && !signal.aborted) {
        await (await fetch(`${BASE}/__up`, { method: 'POST', body: chunk, signal, cache: 'no-store' })).arrayBuffer();
        bytes += chunk.length;
      }
    };
    tick = setInterval(() => progress({ phase: 'upload', value: mbps(bytes, now() - start), step: Math.min(1, (now() - start) / (UP_S * 1000)) }), 250);
    try { await Promise.all([up(), up(), up()]); } finally { clearInterval(tick); }
    const upload = mbps(bytes, now() - start);
    return { ping, jitter, download, upload, time: Date.now() };
  } catch (e) {
    if (signal.aborted) return { cancelled: true };
    throw new Error('Hız testi yapılamadı. İnternet bağlantınızı kontrol edin.');
  } finally {
    ctrl = null;
  }
}

export function cancel() { if (ctrl) ctrl.abort(); }
