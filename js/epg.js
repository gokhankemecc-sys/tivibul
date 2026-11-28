// Kanal rehberi (EPG): epgshare01.online'ın ülke bazlı XMLTV dosyalarını indirir,
// akış halinde açar ve kanallarla adlarına göre eşleştirir (masaüstüyle aynı mantık).

import { nameKey } from './m3u.js';
import { getBytes, canBypassCors, expoCall } from './net.js';
import { idbGet, idbSet } from './store.js';
import { loadList } from './lists.js';

const BASE = 'https://epgshare01.online/epgshare01/epg_ripper_';
const EPG_FILES = {
  tr: ['TR1', 'TR3'], cy: ['CY1'], de: ['DE1'], gb: ['UK1'], fr: ['FR1'], it: ['IT1'], es: ['ES1'],
  nl: ['NL1'], be: ['BE2'], at: ['AT1'], ch: ['CH1'], pt: ['PT1'], ie: ['IE1'], gr: ['GR1'], bg: ['BG1'],
  ro: ['RO1', 'RO2'], pl: ['PL1'], cz: ['CZ1'], sk: ['SK1'], hu: ['HU1'], hr: ['HR1'], rs: ['RS1'],
  ba: ['BA1'], al: ['AL1'], ua: ['UA1'], dk: ['DK1'], se: ['SE1'], no: ['NO1'], fi: ['FI1']
};
const SUFFIX_TO_CODE = { uk: 'gb' };
const PAST_MS = 3 * 3600e3, FUTURE_MS = 30 * 3600e3, TTL_MS = 12 * 3600e3;

// Rehber sunucusu tarayıcı isteklerine (CORS) kapalı: yalnızca uygulama/Expo içinde çalışır
export const supported = canBypassCors && (!!expoCall || (typeof DecompressionStream !== 'undefined' && typeof TextDecoderStream !== 'undefined'));

function decode(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .trim();
}
function parseTime(s) {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-])?(\d{2})?(\d{2})?/.exec(s || '');
  if (!m) return NaN;
  let t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  if (m[7]) t -= (m[7] === '-' ? -1 : 1) * ((+m[8]) * 60 + (+m[9] || 0)) * 60000;
  return t;
}
const idKey = id => nameKey(String(id).replace(/@.*$/, '').replace(/\.[a-z]{2,3}$/i, '').replace(/[._]/g, ' '));
const tag = (xml, name) => { const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(xml); return m ? decode(m[1]) : ''; };

async function fetchGuide(file, out) {
  const bytes = await getBytes(BASE + file + '.xml.gz', { preferNative: true, timeout: 60000 });
  const now = Date.now(), from = now - PAST_MS, to = now + FUTURE_MS;
  const idToKeys = new Map();
  let count = 0;
  const handle = el => {
    if (el.startsWith('<channel')) {
      const id = decode((/id="([^"]*)"/.exec(el) || [])[1] || '');
      const keys = new Set([idKey(id)]);
      for (const m of el.matchAll(/<display-name[^>]*>([\s\S]*?)<\/display-name>/g)) keys.add(nameKey(decode(m[1])));
      keys.delete('');
      idToKeys.set(id, [...keys]);
      return;
    }
    const head = el.slice(0, el.indexOf('>'));
    const start = parseTime((/start="([^"]*)"/.exec(head) || [])[1]);
    const stop = parseTime((/stop="([^"]*)"/.exec(head) || [])[1]);
    if (!(stop > from && start < to)) return;
    const ch = decode((/channel="([^"]*)"/.exec(head) || [])[1] || '');
    const p = { s: start, e: stop, t: tag(el, 'title') };
    const d = tag(el, 'desc');
    if (d) p.d = d.length > 400 ? d.slice(0, 397) + '…' : d;
    const c = tag(el, 'category');
    if (c) p.c = c;
    for (const k of idToKeys.get(ch) || [idKey(ch)]) if (k) (out[k] || (out[k] = [])).push(p);
    count++;
  };
  const reader = new Blob([bytes]).stream()
    .pipeThrough(new DecompressionStream('gzip'))
    .pipeThrough(new TextDecoderStream())
    .getReader();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += value;
    let i = 0;
    while (true) {
      const a = buf.indexOf('<channel ', i), b = buf.indexOf('<programme ', i);
      const st = a < 0 ? b : b < 0 ? a : Math.min(a, b);
      if (st < 0) { i = Math.max(i, buf.length - 20); break; }
      const close = st === a ? '</channel>' : '</programme>';
      const end = buf.indexOf(close, st);
      if (end < 0) { i = st; break; }
      handle(buf.slice(st, end + close.length));
      i = end + close.length;
    }
    buf = buf.slice(i);
  }
  return count;
}

function filesForList(code, channels) {
  if (EPG_FILES[code]) return EPG_FILES[code];
  const codes = new Set();
  for (const ch of channels) {
    const m = /\.([a-z]{2})$/i.exec(ch.tvgId || '');
    if (m) { const c = m[1].toLowerCase(); codes.add(SUFFIX_TO_CODE[c] || c); }
  }
  return [...new Set([...codes].flatMap(c => EPG_FILES[c] || []))].slice(0, 4);
}

const jobs = new Map();
export function getEpg(code, force = false) {
  if (!supported || code === 'fav') return Promise.resolve({ programmes: {}, matched: 0, none: true });
  if (jobs.has(code)) return jobs.get(code);
  const job = (async () => {
    const key = 'epg:' + code;
    const cached = await idbGet(key);
    if (!force && cached && Date.now() - cached.time < TTL_MS) return cached;
    const list = await loadList(code);
    const files = filesForList(code, list.channels || []);
    if (!files.length) return { time: Date.now(), programmes: {}, matched: 0, none: true };
    // Expo: rehber dosyaları Expo tarafında indirilip ayrıştırılır, yalnızca bu listenin programları gelir
    if (expoCall) {
      try {
        const chans = (list.channels || []).map(c => ({ id: c.id, name: c.name, tvgId: c.tvgId }));
        const r = await expoCall('epg', { files, channels: chans }, 240000);
        if (!r.matched && cached) return cached;
        const data = { time: Date.now(), programmes: r.programmes || {}, matched: r.matched || 0 };
        await idbSet(key, data);
        return data;
      } catch {
        return cached || { time: Date.now(), programmes: {}, matched: 0, failed: true };
      }
    }
    const guide = {};
    let ok = false;
    for (const f of files) { try { await fetchGuide(f, guide); ok = true; } catch {} }
    if (!ok) return cached || { time: Date.now(), programmes: {}, matched: 0, failed: true };
    for (const k of Object.keys(guide)) {
      const seen = new Set();
      guide[k] = guide[k].filter(p => { const id = p.s + '|' + p.t; if (seen.has(id)) return false; seen.add(id); return true; }).sort((x, y) => x.s - y.s);
    }
    const programmes = {};
    let matched = 0;
    for (const ch of list.channels || []) {
      const keys = [nameKey(ch.name)];
      if (ch.tvgId) keys.push(idKey(ch.tvgId));
      const k = keys.find(x => x && guide[x]);
      if (k) { programmes[ch.id] = guide[k]; matched++; }
    }
    const data = { time: Date.now(), programmes, matched };
    await idbSet(key, data);
    return data;
  })().finally(() => jobs.delete(code));
  jobs.set(code, job);
  return job;
}
