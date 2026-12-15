// Hesap girişi (Android uygulaması, web ve iPhone/Expo kabuğu): her kullanıcı adının bu cihazda kendi şifresi var.
// "admin" girişte son kullandığı servisi açar, öteki adlar normal TiviBul'u; servisler Ayarlar > Hesap'tan açılır.
// Servislerin kullanıcı adı/şifresi burada SORULMAZ ve SAKLANMAZ; kullanıcı sitenin kendi sayfasında giriş yapar.
// TOD, TV+ ve puhutv: Android ve iPhone'da uygulamanın içinde (Android'de her TiviBul kullanıcısının oturumu ayrı).
// Netflix, HBO Max, Prime Video, Disney+, Exxen, Gain, Crunchyroll: telefonda siteleri oynatmıyor, kendi uygulamaları açılır. Web'de hepsi yeni sekmede.
import { load, save } from './store.js';
import { platform, plugin, expoCall } from './net.js';

const SITES = {
  tod: { name: 'TOD', url: 'https://www.todtv.com.tr/', iosStore: 'https://apps.apple.com/tr/app/id1615398541' },
  tvplus: { name: 'TV+', url: 'https://tvplus.com.tr/', iosStore: 'https://apps.apple.com/tr/app/id835880015' },
  netflix: { name: 'Netflix', url: 'https://www.netflix.com/tr/', app: 'com.netflix.mediaclient', iosStore: 'https://apps.apple.com/tr/app/id363590051' },
  hbomax: { name: 'HBO Max', url: 'https://www.hbomax.com/tr/tr', app: 'com.wbd.stream', iosStore: 'https://apps.apple.com/tr/app/id1666653815' },
  prime: { name: 'Prime Video', url: 'https://www.primevideo.com/', app: 'com.amazon.avod.thirdpartyclient', iosStore: 'https://apps.apple.com/tr/app/id545519333' },
  disney: { name: 'Disney+', url: 'https://www.disneyplus.com/tr-tr', app: 'com.disney.disneyplus', iosStore: 'https://apps.apple.com/tr/app/id1446075923' },
  puhutv: { name: 'puhutv', url: 'https://puhutv.com/', iosStore: 'https://apps.apple.com/tr/app/id1139761721' },
  exxen: { name: 'Exxen', url: 'https://www.exxen.com/', app: 'com.exxen.android', iosStore: 'https://apps.apple.com/tr/app/id1543402064' },
  gain: { name: 'Gain', url: 'https://www.gain.tv/', app: 'com.trgain.mikrogain', iosStore: 'https://apps.apple.com/tr/app/id1516180910' },
  crunchyroll: { name: 'Crunchyroll', url: 'https://www.crunchyroll.com/tr', app: 'com.crunchyroll.crunchyroid', iosStore: 'https://apps.apple.com/tr/app/id329913454' }
};
let site = 'tod';
let current = null; // giriş yapmış kullanıcı
const $ = s => document.querySelector(s);

const isWeb = platform === 'web';
const isExpo = platform === 'expo';
// iPhone kabuğu siteyi içeride açabiliyor mu? (eski kabukta Safari'ye düşülür)
const shellTod = isExpo && !!window.__tivibulKabuk?.tod;
const inApp = platform === 'android' || shellTod;
export const enabled = platform === 'android' || isWeb || isExpo;

// Hesap kaydı: { user, admin: { salt, hash }, users: { küçük harfli ad: { name, salt, hash } } }. Android'de telefonun kendi deposunda da tutulur: WebView,
// localStorage'ı diske gecikmeli yazıyor; girişten hemen sonra uygulama kapanırsa şifre kaydı kaybolabiliyordu.
let acc = {};
const native = platform === 'android' ? plugin('TiviPlayer') : null;
async function loadAccount() {
  acc = load('account', {});
  if (!native) return;
  try {
    const { value } = await native.accountGet();
    if (value) acc = JSON.parse(value); else if (acc.admin || acc.user) await saveAccount(); // eski sürümden geçiş
  } catch (e) { console.warn('hesap kaydı okunamadı', e); }
}
async function saveAccount() {
  save('account', acc);
  if (native) try { await native.accountSet({ value: JSON.stringify(acc) }); } catch (e) { console.warn('hesap kaydı yazılamadı', e); }
}
const userKey = n => String(n || '').trim().toLocaleLowerCase('tr');
const isAdmin = n => userKey(n) === 'admin';
// Son kullanılan servis kullanıcıya göre. iPhone kabuğu seçimi 'sonSite' anahtarına yazar.
const lastKey = () => isExpo ? 'sonSite' : 'sonSite:' + userKey(current);
function lastSite() {
  const v = localStorage.getItem(lastKey()) || (isAdmin(current) ? localStorage.getItem('sonSite') : null);
  return Object.hasOwn(SITES, v) ? v : 'tod';
}

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function hashPassword(pw, salt = hex(crypto.getRandomValues(new Uint8Array(16)))) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 200000 }, key, 256);
  return { salt, hash: hex(bits) };
}

async function signIn() {
  const a = acc;
  const name = $('#lgName').value.trim();
  if (!name) throw new Error('Bir kullanıcı adı yazın.');
  const admin = isAdmin(name);
  const pw = $('#lgPass').value;
  const users = a.users || (a.users = {});
  const saved = admin ? a.admin : users[userKey(name)];
  let user = admin ? 'admin' : name;
  if (saved) {
    if ((await hashPassword(pw, saved.salt)).hash !== saved.hash) throw new Error('Şifre yanlış.');
    if (!admin && saved.name) user = saved.name; // ilk yazıldığı gibi göster
  } else {
    if (pw.length < 4) throw new Error('Şifre en az 4 karakter olmalı.');
    if (admin) a.admin = await hashPassword(pw);
    else users[userKey(name)] = { name, ...(await hashPassword(pw)) };
  }
  if ($('#lgRemember').checked) a.user = user; else delete a.user;
  await saveAccount();
  return user;
}

function syncFields() { $('#lgMsg').textContent = ''; }

function showLogin() {
  $('#login').hidden = false;
  $('#loginForm').hidden = false;
  $('#todPanel').hidden = true;
  $('#lgName').value = $('#lgPass').value = '';
  syncFields();
}

// Web: site yeni sekmede açılır. Sayfa açılışında (tıklama olmadan) tarayıcı sekmeyi engelleyebilir.
function openTodTab() {
  const { name, url } = SITES[site];
  const w = window.open(url, '_blank');
  if (w) w.opener = null;
  $('#todMsg').textContent = w
    ? `${name} yeni sekmede açıldı. İlk seferde orada ${name} hesabınla giriş yap; sonraki açılışlarda oturumun hazır olur.`
    : 'Tarayıcın yeni sekmeyi kendiliğinden açmaya izin vermedi. Devam etmek için aşağıdan seç.';
}

// iPhone, eski kabuk: kabuk (tivibul-expo/App.js) TiviBul dışındaki adresleri kendisi yakalayıp Safari'de açar,
// sayfa yerinde kalır. App Store düğmesi hep görünür.
function openTodSafari() {
  const { name, url } = SITES[site];
  $('#todInstall').textContent = name + ' uygulaması (App Store)';
  $('#todInstall').hidden = false;
  $('#todMsg').textContent = `${name}, Safari'de açılır. İlk seferde orada ${name} hesabınla giriş yap; sonraki açılışlarda oturumun hazır olur. İstersen ${name} uygulamasını da kullanabilirsin.`;
  const go = () => setTimeout(() => leave(url), 300);
  // Açılışta: sayfa yüklenirken adres değiştirmek yüklemeyi yarıda kesebilir
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
}
function leave(url) { location.href = url; }

// Üst güvenli alan (çentik) ölçüsü; kabuk kendi çubuğunu bunun altına koyar
function safeTop() {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;height:env(safe-area-inset-top,0px)';
  document.body.append(d);
  const h = d.offsetHeight;
  d.remove();
  return h;
}

// Ayarlar > Hesap: giriş yapmış kullanıcının BGTV şifresini değiştirir
async function changePassword(currentPw, next) {
  if (!current) throw new Error('Önce giriş yapın.');
  const admin = isAdmin(current);
  const saved = admin ? acc.admin : (acc.users || {})[userKey(current)];
  if (!saved) throw new Error('Bu kullanıcı bulunamadı.');
  if ((await hashPassword(currentPw, saved.salt)).hash !== saved.hash) throw new Error('Mevcut şifre yanlış.');
  if (next.length < 4) throw new Error('Yeni şifre en az 4 karakter olmalı.');
  if ((await hashPassword(next, saved.salt)).hash === saved.hash) throw new Error('Yeni şifre eskisiyle aynı olamaz.');
  Object.assign(saved, await hashPassword(next));
  await saveAccount();
}
const PW = ['#pwCurrent', '#pwNew', '#pwNew2'];
function pwMessage(text, kind = '') { $('#pwMsg').textContent = text; $('#pwMsg').className = 'small ' + (kind ? 'msg-' + kind : 'muted'); }
function resetPassword() {
  PW.forEach(s => { $(s).value = ''; $(s).type = 'password'; });
  $('#pwShow').checked = false;
  $('#pwBox').open = false;
  pwMessage('');
}
function initPassword() {
  $('#pwShow').onchange = () => PW.forEach(s => { $(s).type = $('#pwShow').checked ? 'text' : 'password'; });
  $('#pwForm').addEventListener('submit', async e => {
    e.preventDefault();
    const cur = $('#pwCurrent').value, next = $('#pwNew').value;
    if (!cur) { pwMessage('Mevcut şifreni yaz.', 'bad'); return; }
    if (next.length < 4) { pwMessage('Yeni şifre en az 4 karakter olmalı.', 'bad'); return; }
    if (next !== $('#pwNew2').value) { pwMessage('Yeni şifreler birbirini tutmuyor.', 'bad'); return; }
    $('#pwSave').disabled = true;
    pwMessage('Kaydediliyor…');
    try {
      await changePassword(cur, next);
      PW.forEach(s => { $(s).value = ''; });
      document.activeElement?.blur();
      pwMessage('Şifren değiştirildi. Sonraki girişte yeni şifreni kullan.', 'ok');
    } catch (err) { pwMessage(err.message, 'bad'); }
    finally { $('#pwSave').disabled = false; }
  });
}

// Telefonda Netflix, HBO Max, Prime Video, Disney+, Exxen, Gain, Crunchyroll kendi uygulamasıyla açılır (yoksa mağaza sayfası)
const inOwnApp = id => !isWeb && !!SITES[id].app;
async function openOwnApp() {
  const { name, url, app } = SITES[site];
  $('#todInstall').hidden = true;
  if (platform === 'android') {
    const { opened } = await plugin('TiviPlayer').openApp({ pkg: app });
    $('#todMsg').textContent = opened
      ? `${name} kendi uygulamasında açıldı. Oraya kendi ${name} hesabınla girersin.`
      : `${name} uygulaması bu telefonda yok; Play Store'da açtım. Kurduktan sonra buradan yeniden aç.`;
    return;
  }
  // iPhone: adres, uygulama kuruluysa onu, değilse Safari'yi açar
  $('#todInstall').textContent = name + ' uygulaması (App Store)';
  $('#todInstall').hidden = false;
  $('#todMsg').textContent = `${name} açılıyor. Uygulaması kuruluysa orada, değilse Safari'de kendi hesabınla girersin.`;
  setTimeout(() => leave(url), 300);
}

// id verilmezse son kullanılan site açılır
async function openTod(id) {
  site = Object.hasOwn(SITES, id) ? id : lastSite();
  localStorage.setItem(lastKey(), site);
  if (inOwnApp(site)) {
    $('#login').hidden = false; $('#loginForm').hidden = true; $('#todPanel').hidden = false;
    return openOwnApp();
  }
  if (inApp) $('#login').hidden = true; // site kendi ekranında açılır; dönünce BGTV görünsün
  // Android: TodActivity kullanıcının kendi tarayıcı profilini açar (oturumlar kullanıcıya göre ayrı)
  if (platform === 'android') return plugin('TiviPlayer').openTod({ site, user: userKey(current) });
  if (isWeb) return openTodTab();
  if (shellTod) return expoCall('tod', {
    url: SITES[site].url, ust: safeTop(), secili: site,
    siteler: Object.entries(SITES).filter(([, s]) => !s.app).map(([k, s]) => ({ id: k, ad: s.name, url: s.url }))
  });
  return openTodSafari();
}

function enter(user) {
  const admin = isAdmin(user);
  current = user;
  resetPassword();
  site = lastSite();
  $('#userName').textContent = user;
  $('#todWelcome').textContent = 'Hoş geldin, ' + user;
  // İçeride açılıyorsa sitenin ekranı kapanınca doğrudan TiviBul görünsün
  $('#login').hidden = !admin || inApp;
  $('#loginForm').hidden = true;
  $('#todPanel').hidden = !admin || inApp;
  if (admin) openTod();
}

// Geri tuşu: giriş ekranı açıkken true döner (uygulama kapatılır)
export const isOpen = () => enabled && !$('#login').hidden;

export async function init() {
  if (!enabled) return;
  // Kayıt okunurken arkadaki uygulama görünmesin
  $('#login').hidden = false;
  $('#loginForm').hidden = $('#todPanel').hidden = true;
  $('#accountCard').hidden = false;
  $('#lgShow').onchange = () => { $('#lgPass').type = $('#lgShow').checked ? 'text' : 'password'; };
  $('#lgName').addEventListener('input', syncFields);
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('#lgGo').disabled = true;
    try {
      const user = await signIn();
      document.activeElement?.blur(); // klavyeyi kapat
      $('#lgPass').value = '';
      enter(user);
    } catch (err) {
      $('#lgMsg').textContent = err.message;
    } finally {
      $('#lgGo').disabled = false;
    }
  });
  document.querySelectorAll('[data-site]').forEach(b => {
    b.onclick = () => {
      if (!inApp || inOwnApp(b.dataset.site)) { $('#login').hidden = false; $('#loginForm').hidden = true; $('#todPanel').hidden = false; }
      openTod(b.dataset.site);
    };
  });
  initPassword();
  $('#todInstall').onclick = () => leave(SITES[site].iosStore);
  $('#todToTv').onclick = () => { $('#login').hidden = true; };
  $('#logoutBtn').onclick = $('#todLogout').onclick = () => {
    current = null;
    resetPassword();
    delete acc.user; saveAccount();
    showLogin();
  };
  await loadAccount();
  if (acc.user) enter(acc.user); else showLogin();
}
