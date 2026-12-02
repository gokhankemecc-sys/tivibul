// TiviBul Windows uygulaması (Electron).
// www/ klasöründeki web uygulamasını yerel bir sunucudan (127.0.0.1) açar:
//  - ES modülleri ve YouTube gömülü oynatıcısı http adresi ister (file:// ile çalışmazlar)
//  - webSecurity kapalı: CORS izni olmayan yayın / liste adresleri de açılabilsin
// Yeni sürümler GitHub Releases'tan otomatik indirilip kurulur (electron-updater).
const { app, BrowserWindow, shell, Menu } = require("electron");
const http = require("http");
const fs = require("fs");
const path = require("path");

const WWW = path.join(__dirname, "..", "www");
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png",
  ".svg": "image/svg+xml", ".ico": "image/x-icon"
};

// Deneme için ayrı veri klasörü: TIVIBUL_USER_DATA=klasör
if (process.env.TIVIBUL_USER_DATA) app.setPath("userData", process.env.TIVIBUL_USER_DATA);

// Tek kopya: ikinci kez açılırsa mevcut pencere öne gelir
if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null;
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function startServer() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (p === "/") p = "/index.html";
      const file = path.join(WWW, p);
      if (!file.startsWith(WWW)) { res.writeHead(403); return res.end(); }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
        res.end(data);
      });
    });
    // Sabit kapı: localStorage (favoriler, ayarlar) adrese bağlı, her açılışta aynı kalmalı
    srv.listen(47615, "127.0.0.1", () => resolve("http://127.0.0.1:47615/"));
    srv.on("error", () => srv.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${srv.address().port}/`)));
  });
}

async function createWindow() {
  const url = await startServer();
  win = new BrowserWindow({
    width: 1200, height: 800, minWidth: 380, minHeight: 500,
    backgroundColor: "#0f1115",
    title: "TiviBul",
    icon: path.join(__dirname, "icon.png"),
    autoHideMenuBar: true,
    webPreferences: { webSecurity: false, contextIsolation: true, sandbox: true, autoplayPolicy: "no-user-gesture-required" }
  });
  Menu.setApplicationMenu(null);
  // Dış bağlantılar (güncelleme sayfası vb.) varsayılan tarayıcıda açılır
  win.webContents.setWindowOpenHandler(({ url: u }) => { if (/^https?:/.test(u)) shell.openExternal(u); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, u) => { if (!u.startsWith(url)) { e.preventDefault(); shell.openExternal(u); } });
  // F11: tam ekran
  win.webContents.on("before-input-event", (e, input) => {
    if (input.type === "keyDown" && input.key === "F11") { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.loadURL(url);
}

app.whenReady().then(() => {
  createWindow();
  if (app.isPackaged) {
    try { require("electron-updater").autoUpdater.checkForUpdatesAndNotify().catch(() => {}); } catch {}
  }
});
app.on("window-all-closed", () => app.quit());
