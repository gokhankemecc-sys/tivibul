// Uygulama güncellemesi (yalnızca GitHub'dan dağıtılan Android APK için).
// GitHub sürümlerinde "BGTV-Android-X.Y.Z.apk" dosyasını arar (eski sürümler "TiviBul-Android-…" arar; ikisi de yüklenir); uygulamadakinden
// yeniyse indirme sayfasını açar. Google Play ve App Store sürümlerinde
// güncellemeyi mağaza yapar, bu yüzden orada kapalıdır.

import { APP_VERSION, DISTRIBUTION, GITHUB_REPO } from './config.js';
import { platform } from './net.js';

export const enabled = DISTRIBUTION === 'github' && platform === 'android';

const cmp = (a, b) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
};

export async function check() {
  if (!enabled) return { state: 'disabled' };
  const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=15`, { cache: 'no-store' });
  if (!res.ok) throw new Error('GitHub yanıt vermedi (' + res.status + ')');
  let best = null;
  for (const rel of await res.json()) {
    if (rel.draft || rel.prerelease) continue;
    for (const a of rel.assets || []) {
      const m = /^BGTV-Android-(\d+\.\d+\.\d+)\.apk$/.exec(a.name);
      if (m && (!best || cmp(m[1], best.version) > 0)) best = { version: m[1], url: a.browser_download_url, page: rel.html_url, notes: rel.body || '' };
    }
  }
  if (best && cmp(best.version, APP_VERSION) > 0) return { state: 'available', ...best, current: APP_VERSION };
  return { state: 'latest', current: APP_VERSION };
}
