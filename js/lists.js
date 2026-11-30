// Kanal listeleri ve kendi playlistler.
// Bir ülkenin tüm kaynaklarını dener, çalışanları birleştirir; hiçbiri çalışmazsa
// son kaydedilen listeyi kullanır. Listeler 6 saatte bir yenilenir.

import { COUNTRIES, sourceUrlsFor } from './sources.js';
import { parseM3U, mergeEntries } from './m3u.js';
import { getText } from './net.js';
import { load, save, idbGet, idbSet, idbDel } from './store.js';

const REFRESH_MS = 6 * 3600e3;

// ---------- kendi playlistler ----------
export const playlists = () => load('playlists', []).sort((a, b) => b.addedAt - a.addedAt);
const savePlaylists = p => save('playlists', p);
const newId = () => Math.random().toString(16).slice(2, 14);

export async function addPlaylist({ name, type, url, fileText }) {
  name = String(name || '').trim();
  if (!name) throw new Error('Liste için bir ad yazın.');
  if (name.length > 40) throw new Error('Liste adı en fazla 40 karakter olabilir.');
  const all = playlists();
  if (all.some(p => p.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'))) throw new Error('Bu adda bir liste zaten var.');
  let text;
  if (type === 'url') {
    url = String(url || '').trim();
    if (!/^https?:\/\//i.test(url)) throw new Error('Adres http:// veya https:// ile başlamalı.');
    if (all.some(p => p.type === 'url' && p.src === url)) throw new Error('Bu adres zaten ekli.');
    try { text = await getText(url); } catch (e) { throw new Error('Listeye ulaşılamadı (' + e.message + ').'); }
  } else {
    text = fileText || '';
  }
  const entries = parseM3U(text, url || 'dosya');
  if (!entries.length) throw new Error('Bu kaynakta oynatılabilir kanal bulunamadı. Geçerli bir M3U/M3U8 listesi olduğundan emin olun.');
  const id = newId();
  const item = { id, name, type, src: type === 'url' ? url : '', addedAt: Date.now(), count: mergeEntries(entries, true).length };
  if (type === 'file') await idbSet('plfile:' + id, text);
  savePlaylists([...all, item]);
  return item;
}

export function renamePlaylist(id, name) {
  name = String(name || '').trim();
  if (!name) throw new Error('Ad boş olamaz.');
  const all = playlists();
  if (all.some(p => p.id !== id && p.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'))) throw new Error('Bu adda bir liste zaten var.');
  const p = all.find(x => x.id === id);
  if (p) p.name = name.slice(0, 40);
  savePlaylists(all);
}

export async function removePlaylist(id) {
  savePlaylists(playlists().filter(x => x.id !== id));
  await idbDel('plfile:' + id);
  await idbDel('list:pl:' + id);
  await idbDel('epg:pl:' + id);
}

export function setPlaylistCount(id, count) {
  const all = playlists();
  const p = all.find(x => x.id === id);
  if (p && p.count !== count) { p.count = count; savePlaylists(all); }
}

// ---------- liste adları ----------
export function listName(code) {
  if (code === 'fav') return 'Favorilerim';
  if (code.startsWith('pl:')) return (playlists().find(p => 'pl:' + p.id === code) || {}).name || 'Listem';
  return (COUNTRIES.find(c => c.code === code) || {}).name || code;
}

// ---------- yükleme ----------
async function readSource(src) {
  if (src.startsWith('plfile:')) return (await idbGet(src)) || '';
  return getText(src);
}

function sourcesFor(code) {
  if (code.startsWith('pl:')) {
    const p = playlists().find(x => 'pl:' + x.id === code);
    if (!p) return [];
    return [p.type === 'file' ? 'plfile:' + p.id : p.src];
  }
  const c = COUNTRIES.find(x => x.code === code);
  return c ? sourceUrlsFor(c) : [];
}

const jobs = new Map();

// onUpdate: yavaş kaynaklar sonradan gelince tam liste ile çağrılır
export function loadList(code, force = false, onUpdate = null) {
  const k = code + (force ? '!' : '');
  if (jobs.has(k)) return jobs.get(k);
  const job = doLoad(code, force, onUpdate).finally(() => jobs.delete(k));
  jobs.set(k, job);
  return job;
}

async function doLoad(code, force, onUpdate) {
  const cacheKey = 'list:' + code;
  const cached = await idbGet(cacheKey);
  if (!force && cached && Date.now() - cached.time < REFRESH_MS) return { ...cached, fromCache: true };

  const keepOrder = code.startsWith('pl:');
  const urls = sourcesFor(code);
  const results = new Array(urls.length).fill(null);
  const build = () => {
    const entries = [];
    const report = urls.map((url, i) => {
      const r = results[i];
      const ok = !!(r && r.length);
      if (ok) entries.push(...r);
      // GIZLE/ENGELLE kuralları yalnızca en öncelikli kopyadan alınır; eski bir yedek kopya
      // (ör. jsDelivr önbelleği) geri gelen kanalları yeniden gizlemesin
      if (r && (r.hide || r.block) && !entries.hide && !entries.block) {
        entries.hide = r.hide || [];
        entries.block = r.block || [];
      }
      return { url, ok };
    });
    return { entries, report };
  };
  let firstOk;
  const gotOne = new Promise(r => (firstOk = r));
  const all = Promise.all(urls.map((u, i) => readSource(u)
    .then(t => { results[i] = parseM3U(t, u); if (results[i].length) firstOk(); })
    .catch(() => { results[i] = []; })));
  await Promise.race([all, gotOne.then(() => new Promise(r => setTimeout(r, 3000)))]);
  const done = results.every(r => r !== null);

  const { entries, report } = build();
  if (!entries.length) {
    if (!done) await all;
    const again = build();
    if (!again.entries.length) {
      if (cached) return { ...cached, fromCache: true, offline: true };
      return { code, time: Date.now(), channels: [], report: again.report, offline: true };
    }
  }
  const data = { code, time: Date.now(), channels: mergeEntries(build().entries, keepOrder), report: build().report };
  await idbSet(cacheKey, data);
  if (!done) {
    all.then(async () => {
      const full = build();
      const fin = { code, time: Date.now(), channels: mergeEntries(full.entries, keepOrder), report: full.report };
      await idbSet(cacheKey, fin);
      if (onUpdate) onUpdate(fin);
    });
  }
  return data;
}

export async function clearCache() {
  await idbDel('list:');
  await idbDel('epg:');
}
