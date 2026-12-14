// Hesap girişi (Android uygulaması, web ve iPhone/Expo kabuğu): "admin" TOD ve TV+'ı açar, başka her ad normal TiviBul'u açar.
// Bu sitelerin kullanıcı adı/şifresi burada SORULMAZ ve SAKLANMAZ; kullanıcı sitenin kendi
// sayfasında bir kez giriş yapar, oturum orada kalır. Android ve iPhone'da site uygulamanın içinde açılır;
// web'de tarayıcı buna izin vermediği için yeni sekmede.
import { load, save } from './store.js';
import { platform, plugin, expoCall } from './net.js';

const SITES = {
  tod: { name: 'TOD', url: 'https://www.todtv.com.tr/', iosStore: 'https://apps.apple.com/tr/app/id1615398541' },
  tvplus: { name: 'TV+', url: 'https://tvplus.com.tr/', iosStore: 'https://apps.apple.com/tr/app/id835880015' }
};
let site = localStorage.getItem('sonSite') === 'tvplus' ? 'tvplus' : 'tod'; // açılışta son kullanılan gelir (iPhone kabuğu da yazar)
const $ = s => document.querySelector(s);

const isWeb = platform === 'web';
const isExpo = platform === 'expo';
// iPhone kabuğu siteyi içeride açabiliyor mu? (eski kabukta Safari'ye düşülür)
const shellTod = isExpo && !!window.__tivibulKabuk?.tod;
const inApp = platform === 'android' || shellTod;
export const enabled = platform === 'android' || isWeb || isExpo;

// Hesap kaydı: { user, admin: { salt, hash } }. Android'de telefonun kendi deposunda da tutulur: WebView,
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
const isAdmin = n => n.trim().toLowerCase() === 'admin';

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
  if (admin) {
    const pw = $('#lgPass').value;
    if (a.admin) {
      if ((await hashPassword(pw, a.admin.salt)).hash !== a.admin.hash) throw new Error('Şifre yanlış.');
    } else {
      if (pw.length < 4) throw new Error('Şifre en az 4 karakter olmalı.');
      a.admin = await hashPassword(pw);
    }
  }
  const user = admin ? 'admin' : name;
  if ($('#lgRemember').checked) a.user = user; else delete a.user;
  await saveAccount();
  return user;
}

function syncFields() {
  const a = isAdmin($('#lgName').value), has = !!acc.admin;
  $('#lgPassField').hidden = !a;
  $('#lgFirst').hidden = has; // bu cihazda ilk giriş: yazılan şifre kaydedilir
  $('#lgMsg').textContent = '';
}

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

// id verilmezse son kullanılan site açılır
async function openTod(id) {
  // Android'de son kullanılanı sitelerin ekranı (TodActivity) kendisi saklar: geçiş orada yapılır
  if (platform === 'android') return plugin('TiviPlayer').openTod(id ? { site: id } : {});
  site = id || (localStorage.getItem('sonSite') === 'tvplus' ? 'tvplus' : 'tod');
  localStorage.setItem('sonSite', site);
  if (isWeb) return openTodTab();
  if (shellTod) return expoCall('tod', {
    url: SITES[site].url, ust: safeTop(), secili: site,
    siteler: Object.entries(SITES).map(([k, s]) => ({ id: k, ad: s.name, url: s.url }))
  });
  return openTodSafari();
}

function enter(user) {
  const admin = isAdmin(user);
  $('#userName').textContent = user;
  $('#siteBtns').hidden = !admin;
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
      if (!inApp) { $('#login').hidden = false; $('#loginForm').hidden = true; $('#todPanel').hidden = false; }
      openTod(b.dataset.site);
    };
  });
  $('#todInstall').onclick = () => leave(SITES[site].iosStore);
  $('#todToTv').onclick = () => { $('#login').hidden = true; };
  $('#logoutBtn').onclick = $('#todLogout').onclick = () => {
    delete acc.user; saveAccount();
    showLogin();
  };
  await loadAccount();
  if (acc.user) enter(acc.user); else showLogin();
}
