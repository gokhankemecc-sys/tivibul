// tivibul — M3U tabanlı TV kanal bulucu ve oynatıcı
const DEFAULT_URL = "https://iptv-org.github.io/iptv/countries/tr.m3u";
const $ = (id) => document.getElementById(id);

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("tivibul:" + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("tivibul:" + k, JSON.stringify(v)); } catch {} },
};

let channels = [];
let group = "Tümü";
let current = null;
let favs = new Set(store.get("favs", []));
let recent = store.get("recent", []);
let broken = new Set(store.get("broken", []));
let hideBroken = store.get("hideBroken", false);
let hls = null;
const ALL = "Tümü", FAV = "★ Favoriler", RECENT = "🕘 Son izlenenler";

// ---------- M3U ayrıştırma ----------
function parseM3U(text) {
  const out = [];
  const lines = text.split(/\r?\n/);
  let info = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF")) {
      const attr = (n) => (line.match(new RegExp(n + '="([^"]*)"')) || [])[1] || "";
      const name = line.slice(line.lastIndexOf(",") + 1).trim();
      info = {
        name: name || attr("tvg-name") || "Adsız kanal",
        logo: attr("tvg-logo"),
        group: (attr("group-title") || "Diğer").split(";")[0] || "Diğer",
      };
    } else if (!line.startsWith("#") && info) {
      out.push({ ...info, url: line, id: line, num: out.length + 1 });
      info = null;
    }
  }
  return out;
}

async function loadFromUrl(url) {
  toast("Liste yükleniyor…");
  if (!channels.length) $("list").innerHTML = '<li class="empty">Kanallar yükleniyor…</li>';
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error("sunucu " + res.status + " döndü");
    setChannels(parseM3U(await res.text()));
    store.set("url", url);
  } catch (e) {
    const why = e.name === "TimeoutError" ? "bağlantı zaman aşımına uğradı" : e.message;
    toast("Liste yüklenemedi: " + why);
    if (!channels.length) {
      $("list").innerHTML = '<li class="empty"><span>Kanal listesi yüklenemedi. İnternet bağlantını kontrol et.</span><button id="retryBtn">Tekrar dene</button></li>';
      $("retryBtn").onclick = () => loadFromUrl(url);
    }
  }
}

function setChannels(list) {
  scanToken++;
  $("scanBtn").disabled = false;
  $("scanBtn").textContent = "⟳";
  $("progress").classList.remove("show");
  channels = list;
  group = ALL;
  renderGroups();
  renderList();
  toast(list.length + " kanal bulundu");
  const last = channels.find((c) => c.id === store.get("last", null));
  if (last && !current) play(last);
}

// ---------- Görünüm ----------
function renderGroups() {
  const counts = {};
  channels.forEach((c) => (counts[c.group] = (counts[c.group] || 0) + 1));
  const names = [ALL, FAV, RECENT, ...Object.keys(counts).sort((a, b) => a.localeCompare(b, "tr"))];
  $("groups").innerHTML = "";
  for (const g of names) {
    const b = document.createElement("button");
    b.textContent = g;
    b.className = g === group ? "on" : "";
    b.onclick = () => { group = g; renderGroups(); renderList(); };
    $("groups").appendChild(b);
  }
}

function filtered() {
  const q = $("search").value.trim().toLocaleLowerCase("tr");
  const match = (c) => (!q || c.name.toLocaleLowerCase("tr").includes(q)) &&
    !(hideBroken && broken.has(c.id) && !(current && current.id === c.id));
  if (group === RECENT) {
    const byId = new Map(channels.map((c) => [c.id, c]));
    return recent.map((id) => byId.get(id)).filter((c) => c && match(c));
  }
  return channels.filter((c) =>
    (group === ALL || (group === FAV ? favs.has(c.id) : c.group === group)) && match(c)
  );
}

function renderList() {
  const ul = $("list");
  ul.innerHTML = "";
  const items = filtered();
  if (!items.length) {
    ul.innerHTML = `<li class="empty">${channels.length ? "Sonuç yok" : "Liste boş — ⚙ ile bir liste yükle"}</li>`;
    return;
  }
  const frag = document.createDocumentFragment();
  for (const c of items.slice(0, 1500)) {
    const li = document.createElement("li");
    li.className = (current && current.id === c.id ? "on " : "") + (broken.has(c.id) ? "broken" : "");
    if (broken.has(c.id)) li.title = "Son denemede açılmadı";
    const img = document.createElement("img");
    img.loading = "lazy";
    img.src = c.logo || "";
    img.onerror = () => (img.style.visibility = "hidden");
    const no = document.createElement("span");
    no.className = "no";
    no.textContent = c.num;
    const nm = document.createElement("span");
    nm.className = "nm";
    nm.textContent = c.name;
    li.append(no, img, nm);
    if (favs.has(c.id)) { const s = document.createElement("span"); s.className = "star"; s.textContent = "★"; li.append(s); }
    li.onclick = () => play(c);
    frag.appendChild(li);
  }
  ul.appendChild(frag);
}

// ---------- Oynatıcı ----------
function play(c) {
  current = c;
  store.set("last", c.id);
  recent = [c.id, ...recent.filter((id) => id !== c.id)].slice(0, 20);
  store.set("recent", recent);
  const video = $("video");
  video.controls = true; // denetimler ancak bir kanal seçilince görünsün
  $("player").classList.remove("idle");
  document.body.classList.add("playing");
  const overlay = $("overlay");
  overlay.textContent = "Yükleniyor…";
  overlay.classList.remove("hide");
  $("nowName").textContent = c.num + " · " + c.name;
  $("nowGroup").textContent = c.group;
  $("nowLogo").src = c.logo || "";
  updateFav();
  renderList();

  if (hls) { hls.destroy(); hls = null; }
  const fail = () => {
    if (current !== c) return;
    overlay.textContent = "Bu yayın şu an açılamıyor. Başka bir kanal dene.";
    overlay.classList.remove("hide");
    if (!broken.has(c.id)) { broken.add(c.id); store.set("broken", [...broken]); renderList(); }
  };

  if (window.Hls && Hls.isSupported() && /\.m3u8|m3u8/i.test(c.url)) {
    hls = new Hls();
    hls.loadSource(c.url);
    hls.attachMedia(video);
    hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}));
    hls.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) fail(); });
  } else {
    video.src = c.url;
    video.play().catch(() => {});
    video.onerror = fail;
  }
  video.onplaying = () => {
    overlay.classList.add("hide");
    if (broken.delete(c.id)) { store.set("broken", [...broken]); renderList(); }
  };
}

function updateFav() {
  const on = current && favs.has(current.id);
  $("favBtn").textContent = on ? "★" : "☆";
  $("favBtn").title = on ? "Favorilerden çıkar" : "Favorilere ekle";
}

$("favBtn").onclick = () => {
  if (!current) return;
  favs.has(current.id) ? favs.delete(current.id) : favs.add(current.id);
  store.set("favs", [...favs]);
  updateFav();
  renderList();
};

// ---------- Açılmayanları gizle ----------
function updateHideBtn() {
  $("hideBtn").classList.toggle("on", hideBroken);
  $("hideBtn").title = hideBroken ? "Açılmayan kanalları göster" : "Açılmayan kanalları gizle";
}
$("hideBtn").onclick = () => {
  hideBroken = !hideBroken;
  store.set("hideBroken", hideBroken);
  updateHideBtn();
  renderList();
  toast(hideBroken ? "Açılmayan kanallar gizlendi" : "Tüm kanallar gösteriliyor");
};
updateHideBtn();

// ---------- Resim içinde resim ----------
async function togglePip() {
  const v = $("video");
  try {
    if (document.pictureInPictureElement) await document.exitPictureInPicture();
    else if (v.readyState >= 1) await v.requestPictureInPicture();
    else toast("Önce bir kanal aç");
  } catch { toast("Bu tarayıcı küçük pencereyi desteklemiyor"); }
}
$("pipBtn").onclick = togglePip;
if (!document.pictureInPictureEnabled) $("pipBtn").hidden = true;

// ---------- Ses hafızası ----------
{
  const v = $("video");
  v.volume = store.get("volume", 1);
  v.muted = store.get("muted", false);
  v.addEventListener("volumechange", () => { store.set("volume", v.volume); store.set("muted", v.muted); });
}

// ---------- Kumanda gibi numarayla kanal değiştirme ----------
let digits = "", digitTimer;
function typeDigit(d) {
  digits = (digits + d).slice(0, 4);
  const osd = $("osd");
  const hit = channels.find((c) => c.num === Number(digits));
  osd.textContent = digits + (hit ? "  " + hit.name : "");
  osd.classList.add("show");
  clearTimeout(digitTimer);
  digitTimer = setTimeout(() => {
    const c = channels.find((x) => x.num === Number(digits));
    if (c) play(c); else toast(digits + " numaralı kanal yok");
    digits = "";
    osd.classList.remove("show");
  }, 1200);
}

// ---------- Kanal tarama: tüm yayınları toplu kontrol et ----------
let scanToken = 0;
async function checkStream(url) {
  if (!/^https?:/i.test(url)) return true;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!res.ok) return false;
    if (/m3u8/i.test(url) || /mpegurl/i.test(res.headers.get("content-type") || "")) {
      return (await res.text()).slice(0, 500).includes("#EXTM3U");
    }
    res.body?.cancel();
    return true;
  } catch { return false; }
}

async function scanChannels() {
  if (!channels.length) return;
  const token = ++scanToken;
  const btn = $("scanBtn"), bar = $("progress");
  btn.disabled = true;
  bar.classList.add("show");
  let done = 0, bad = 0;
  const queue = [...channels];
  const worker = async () => {
    while (queue.length && token === scanToken) {
      const c = queue.shift();
      const ok = await checkStream(c.url);
      if (token !== scanToken) return;
      ok ? broken.delete(c.id) : (broken.add(c.id), bad++);
      done++;
      bar.style.setProperty("--p", (done / channels.length) * 100 + "%");
      btn.textContent = Math.round((done / channels.length) * 100) + "%";
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  if (token !== scanToken) return;
  store.set("broken", [...broken]);
  renderList();
  btn.disabled = false;
  btn.textContent = "⟳";
  bar.classList.remove("show");
  toast(`Tarama bitti: ${done - bad} kanal açık, ${bad} kanal açılmıyor`);
}
$("scanBtn").onclick = scanChannels;

// ---------- Ülke seçici ----------
let countriesLoaded = false;
async function loadCountries() {
  if (countriesLoaded) return;
  const sel = $("country");
  try {
    const list = await (await fetch("https://iptv-org.github.io/api/countries.json")).json();
    const tr = new Intl.DisplayNames(["tr"], { type: "region" });
    const name = (c) => { try { return tr.of(c.code) || c.name; } catch { return c.name; } };
    list
      .map((c) => ({ code: c.code.toLowerCase(), label: (c.flag ? c.flag + " " : "") + name(c) }))
      .sort((a, b) => a.label.replace(/^\S+\s/, "").localeCompare(b.label.replace(/^\S+\s/, ""), "tr"))
      .forEach((c) => sel.add(new Option(c.label, `https://iptv-org.github.io/iptv/countries/${c.code}.m3u`)));
    countriesLoaded = true;
    sel.options[0].textContent = "— Ülke seç —";
    sel.value = store.get("url", DEFAULT_URL);
    if (!sel.value) sel.selectedIndex = 0;
  } catch { sel.options[0].textContent = "Ülke listesi yüklenemedi"; }
}
$("country").onchange = (e) => { if (e.target.value) $("m3uUrl").value = e.target.value; };

// ---------- Ayarlar ----------
$("settingsBtn").onclick = () => { $("m3uUrl").value = store.get("url", DEFAULT_URL); $("settings").showModal(); loadCountries(); };
document.querySelectorAll(".presets button").forEach((b) => (b.onclick = () => ($("m3uUrl").value = b.dataset.url)));
$("loadBtn").onclick = (e) => {
  const file = $("m3uFile").files[0];
  if (file) {
    e.preventDefault();
    file.text().then((t) => { setChannels(parseM3U(t)); $("settings").close(); });
    return;
  }
  const url = $("m3uUrl").value.trim();
  if (url) loadFromUrl(url);
};

// ---------- Klavye: ↑/↓ kanal değiştir, / arama ----------
document.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") { if (e.key === "Escape") e.target.blur(); return; }
  if (e.key === "/") { e.preventDefault(); $("search").focus(); }
  if (/^[0-9]$/.test(e.key)) { typeDigit(e.key); return; }
  if (e.key === "p" || e.key === "P") togglePip();
  if (e.key === "m" || e.key === "M") $("video").muted = !$("video").muted;
  if (e.key === "f" || e.key === "F") {
    document.fullscreenElement ? document.exitFullscreen() : $("video").parentElement.requestFullscreen?.();
  }
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const items = filtered();
    if (!items.length) return;
    e.preventDefault();
    let i = current ? items.findIndex((c) => c.id === current.id) : -1;
    i = (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    play(items[i]);
  }
});

$("search").oninput = renderList;

let toastTimer;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2500);
}

loadFromUrl(store.get("url", DEFAULT_URL));

// Android/iOS uygulamasının içinde service worker'a gerek yok.
const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

// ---------- Android geri tuşu ----------
// Sırayla: açık pencereyi kapat → tam ekrandan çık → aramayı temizle → "Tümü"ye dön → uygulamadan çık
function handleBack() {
  if ($("settings").open) { $("settings").close(); return true; }
  if (document.fullscreenElement) { document.exitFullscreen(); return true; }
  if ($("search").value) { $("search").value = ""; $("search").blur(); renderList(); return true; }
  if (group !== ALL) { group = ALL; renderGroups(); renderList(); return true; }
  return false;
}
// Yan çevrilip yayın açıkken sistem çubuklarını gizle (sinema modu)
const Bars = isNative && window.Capacitor.Plugins && window.Capacitor.Plugins.SystemBars;
if (Bars) {
  const land = matchMedia("(orientation: landscape) and (max-height: 520px)");
  const sync = () => {
    const cinema = land.matches && document.body.classList.contains("playing");
    (cinema ? Bars.hide() : Bars.show()).catch?.(() => {});
  };
  land.addEventListener("change", sync);
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ["class"] });
}

const AppPlugin = isNative && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
if (AppPlugin) {
  AppPlugin.addListener("backButton", () => { if (!handleBack()) AppPlugin.exitApp(); });
  // Uygulama arka plana geçince yayını durdur, öne gelince devam et
  AppPlugin.addListener("appStateChange", ({ isActive }) => {
    const v = $("video");
    if (!current) return;
    isActive ? v.play().catch(() => {}) : v.pause();
  });
}
if ("serviceWorker" in navigator && !isNative) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
