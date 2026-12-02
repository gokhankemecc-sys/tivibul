// Web dosyalarını www/ klasörüne kopyalar (Capacitor bu klasörü uygulamaya koyar).
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const out = path.join(root, "www");
const files = ["index.html", "style.css", "app.js", "manifest.json", "icon.svg", "sw.js", "vendor/hls.min.js"];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "vendor"), { recursive: true });
for (const f of files) fs.copyFileSync(path.join(root, f), path.join(out, f));
console.log(`www/ hazır (${files.length} dosya)`);
