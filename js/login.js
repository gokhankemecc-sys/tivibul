// Hesap girişi (Android uygulaması, web ve iPhone/Expo kabuğu): "admin" TOD'u açar, başka her ad normal TiviBul'u açar.
// TOD kullanıcı adı/şifresi burada SORULMAZ ve SAKLANMAZ; kullanıcı TOD'un kendi uygulamasında
// ya da sitesinde bir kez giriş yapar, oturum orada kalır.
import { load, save } from './store.js';
import { platform, plugin } from './net.js';

const TOD_URL = 'https://www.todtv.com.tr/';
const TOD_STORE = 'https://play.google.com/store/apps/details?id=com.digiturk.tod.mobil';
const TOD_STORE_IOS = 'https://apps.apple.com/tr/app/id1615398541';
const $ = s => document.querySelector(s);

const isWeb = platform === 'web';
const isExpo = platform === 'expo';
export const enabled = platform === 'android' || isWeb || isExpo;
const account = () => load('account', {}); // { user, admin: { salt, hash } }
const isAdmin = n => n.trim().toLowerCase() === 'admin';

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function hashPassword(pw, salt = hex(crypto.getRandomValues(new Uint8Array(16)))) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 200000 }, key, 256);
  return { salt, hash: hex(bits) };
}

async function signIn() {
  const a = account();
  const name = $('#lgName').value.trim();
  if (!name) throw new Error('Bir kullanıcı adı yazın.');
  const admin = isAdmin(name);
  if (admin) {
    const pw = $('#lgPass').value;
    if (a.admin) {
      if ((await hashPassword(pw, a.admin.salt)).hash !== a.admin.hash) throw new Error('Şifre yanlış.');
    } else {
      if (pw.length < 4) throw new Error('Şifre en az 4 karakter olmalı.');
      if (pw !== $('#lgPass2').value) throw new Error('İki şifre aynı değil.');
      a.admin = await hashPassword(pw);
    }
  }
  const user = admin ? 'admin' : name;
  if ($('#lgRemember').checked) a.user = user; else delete a.user;
  save('account', a);
  return user;
}

function syncFields() {
  const a = isAdmin($('#lgName').value), has = !!account().admin;
  $('#lgPassField').hidden = !a;
  $('#lgPass2Field').hidden = !a || has;
  $('#lgPassLabel').textContent = has ? 'Şifre' : 'Yeni yönetici şifresi belirle';
  $('#lgMsg').textContent = '';
}

function showLogin() {
  $('#login').hidden = false;
  $('#loginForm').hidden = false;
  $('#todPanel').hidden = true;
  $('#lgName').value = $('#lgPass').value = $('#lgPass2').value = '';
  syncFields();
}

// Web: TOD yeni sekmede açılır. Sayfa açılışında (tıklama olmadan) tarayıcı sekmeyi engelleyebilir.
function openTodTab() {
  const w = window.open(TOD_URL, '_blank');
  if (w) w.opener = null;
  $('#todMsg').textContent = w
    ? 'TOD yeni sekmede açıldı. İlk seferde orada TOD hesabınla giriş yap; sonraki açılışlarda oturumun hazır olur.'
    : 'Tarayıcın yeni sekmeyi kendiliğinden açmaya izin vermedi. Devam etmek için “TOD\'u aç”a bas.';
}

// iPhone (Expo): kabuk (tivibul-expo/App.js) TiviBul dışındaki adresleri kendisi yakalayıp Safari'de açar,
// sayfa yerinde kalır. TOD iPhone'da uygulamayı açan bir site bağlantısı tanımlamadığı için App Store düğmesi hep görünür.
function openTodSafari() {
  $('#todInstall').textContent = 'TOD uygulaması (App Store)';
  $('#todInstall').hidden = false;
  $('#todMsg').textContent = 'TOD, Safari\'de açılır. İlk seferde orada TOD hesabınla giriş yap; sonraki açılışlarda oturumun hazır olur. İstersen TOD uygulamasını da kullanabilirsin.';
  const go = () => setTimeout(() => leave(TOD_URL), 300);
  // Açılışta: sayfa yüklenirken adres değiştirmek yüklemeyi yarıda kesebilir
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
}
function leave(url) { location.href = url; }

async function openTod() {
  if (isWeb) return openTodTab();
  if (isExpo) return openTodSafari();
  $('#todMsg').textContent = 'TOD açılıyor…';
  let opened = false;
  try { opened = (await plugin('TiviPlayer').openTod()).opened; } catch { /* site ile devam */ }
  $('#todInstall').hidden = opened;
  $('#todMsg').textContent = opened
    ? 'TOD uygulaması açıldı. İlk seferde orada TOD hesabınla giriş yap; sonraki açılışlarda oturumun hazır olur.'
    : 'TOD uygulaması bu cihazda yüklü değil, sitesi açıldı. En rahat izleme için TOD uygulamasını yükle.';
  if (!opened) openPage(TOD_URL);
}
function openPage(url) {
  plugin('Browser').open({ url }).catch(() => window.open(url, '_blank'));
}

function enter(user) {
  const admin = isAdmin(user);
  $('#userName').textContent = user;
  $('#todBtn').hidden = !admin;
  $('#login').hidden = !admin;
  $('#loginForm').hidden = true;
  $('#todPanel').hidden = !admin;
  if (admin) openTod();
}

// Geri tuşu: giriş ekranı açıkken true döner (uygulama kapatılır)
export const isOpen = () => enabled && !$('#login').hidden;

export function init() {
  if (!enabled) return;
  $('#accountCard').hidden = false;
  $('#lgName').addEventListener('input', syncFields);
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('#lgGo').disabled = true;
    try {
      const user = await signIn();
      document.activeElement?.blur(); // klavyeyi kapat
      $('#lgPass').value = $('#lgPass2').value = '';
      enter(user);
    } catch (err) {
      $('#lgMsg').textContent = err.message;
    } finally {
      $('#lgGo').disabled = false;
    }
  });
  $('#todOpen').onclick = $('#todBtn').onclick = () => { $('#login').hidden = false; $('#loginForm').hidden = true; $('#todPanel').hidden = false; openTod(); };
  $('#todInstall').onclick = () => (isExpo ? leave(TOD_STORE_IOS) : openPage(TOD_STORE));
  $('#todToTv').onclick = () => { $('#login').hidden = true; };
  $('#logoutBtn').onclick = $('#todLogout').onclick = () => {
    const a = account(); delete a.user; save('account', a);
    showLogin();
  };
  const { user } = account();
  if (user) enter(user); else showLogin();
}
