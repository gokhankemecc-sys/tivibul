// icon.svg'den Android/iOS simge ve açılış ekranı kaynaklarını üretir (assets/ klasörüne).
// Sonra: npx capacitor-assets generate
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const root = path.join(__dirname, "..");
const svg = fs.readFileSync(path.join(root, "icon.svg"));
const out = path.join(root, "assets");
const BG = "#0f1115";
fs.mkdirSync(out, { recursive: true });

(async () => {
  // Tam simge (iOS + eski Android)
  // Köşeler şeffaf olmamalı (App Store kabul etmez); sistem köşeleri kendisi yuvarlar.
  await sharp(svg, { density: 300 }).resize(1024, 1024).flatten({ background: BG })
    .removeAlpha().png().toFile(path.join(out, "icon-only.png"));

  // Android uyarlanabilir simge: ön plan (kenar boşluklu) + düz arka plan
  const fg = await sharp(svg, { density: 300 }).resize(680, 680).png().toBuffer();
  await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: fg, gravity: "center" }]).png().toFile(path.join(out, "icon-foreground.png"));
  await sharp({ create: { width: 1024, height: 1024, channels: 4, background: BG } })
    .png().toFile(path.join(out, "icon-background.png"));

  // Açılış ekranı: koyu zemin ortasında simge
  const mid = await sharp(svg, { density: 300 }).resize(600, 600).png().toBuffer();
  for (const name of ["splash.png", "splash-dark.png"]) {
    await sharp({ create: { width: 2732, height: 2732, channels: 4, background: BG } })
      .composite([{ input: mid, gravity: "center" }]).png().toFile(path.join(out, name));
  }
  console.log("assets/ hazır");
})();
