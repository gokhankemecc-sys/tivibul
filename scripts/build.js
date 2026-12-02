// Uygulama dosyalarını www/ klasörüne hazırlar (Capacitor ve masaüstü uygulaması bu klasörü kullanır).
// Kaynak: web/ klasörü (gh-pages dalı; GitHub Pages'te yayında olan web sürümü).
//   node scripts/build.js [--dist github|play|appstore|web|desktop] [--version 1.2.0]
// js/config.js, hedefe göre (sürüm numarası ve dağıtım şekli) yeniden yazılır.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const src = path.join(root, "web");
const out = path.join(root, "www");
const arg = (name, def) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : def; };
const pkg = require(path.join(root, "package.json"));
const dist = arg("dist", "github");
const version = arg("version", pkg.version);

if (!fs.existsSync(path.join(src, "index.html"))) {
  console.error("web/ klasörü yok. Önce şunu çalıştırın: git worktree add web gh-pages");
  process.exit(1);
}

// Service worker ve bağlantı test sayfası yalnızca web sürümünde gerekli
const skip = new Set([".git", ".nojekyll", "tani.html", "CNAME"]);
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true, filter: p => !skip.has(path.basename(p)) });

const cfgFile = path.join(out, "js", "config.js");
const cfg = fs.readFileSync(cfgFile, "utf8")
  .replace(/APP_VERSION = '[^']*'/, `APP_VERSION = '${version}'`)
  .replace(/DISTRIBUTION = '[^']*'/, `DISTRIBUTION = '${dist}'`);
fs.writeFileSync(cfgFile, cfg);
console.log(`www/ hazır (web/ → www/, sürüm ${version}, dağıtım: ${dist})`);
