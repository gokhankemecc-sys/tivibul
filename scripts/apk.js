// Android uygulamasını derler.
//   npm run apk          → dist/tivibul.apk          (deneme sürümü)
//   npm run apk:release  → dist/tivibul-release.apk ve dist/tivibul-release.aab (imzalı, paylaşılabilir)
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const release = process.argv.includes("--release");
const root = path.join(__dirname, "..");
const android = path.join(root, "android");

// Java 21'i bul (Gradle 8.14 daha yeni Java ile çalışmıyor)
function findJdk21() {
  const base = "C:\\Program Files\\Microsoft";
  try {
    const dir = fs.readdirSync(base).filter((d) => d.startsWith("jdk-21")).sort().pop();
    if (dir) return path.join(base, dir);
  } catch {}
  return process.env.JAVA_HOME;
}
const env = {
  ...process.env,
  JAVA_HOME: findJdk21(),
  ANDROID_HOME: process.env.ANDROID_HOME || "C:\\Users\\zcola\\Android\\Sdk",
};
if (!env.JAVA_HOME) { console.error("Java 21 bulunamadı: winget install Microsoft.OpenJDK.21"); process.exit(1); }
if (release && !fs.existsSync(path.join(android, "keystore.properties"))) {
  console.error("İmza anahtarı yok: android/keystore.properties bulunamadı."); process.exit(1);
}
const run = (cmd, cwd = root) => execSync(cmd, { cwd, env, stdio: "inherit" });

// Android sürüm numarası android/app/build.gradle içindeki versionName ile aynı olmalı
const gradle = fs.readFileSync(path.join(android, "app", "build.gradle"), "utf8");
const version = (gradle.match(/versionName "([^"]+)"/) || [])[1] || "1.0.0";
run(`node scripts/build.js --dist github --version ${version}`);
run("npx cap sync android");
const gradlew = `"${path.join(android, "gradlew.bat")}"`;
run(release ? `${gradlew} assembleRelease bundleRelease --console=plain` : `${gradlew} assembleDebug --console=plain`, android);

const out = path.join(root, "dist");
fs.mkdirSync(out, { recursive: true });
const outputs = path.join(android, "app", "build", "outputs");
if (release) {
  fs.copyFileSync(path.join(outputs, "apk", "release", "app-release.apk"), path.join(out, "tivibul-release.apk"));
  fs.copyFileSync(path.join(outputs, "bundle", "release", "app-release.aab"), path.join(out, "tivibul-release.aab"));
  console.log("\nHazır: dist\\tivibul-release.apk (paylaşmak için) ve dist\\tivibul-release.aab (Google Play için)");
} else {
  fs.copyFileSync(path.join(outputs, "apk", "debug", "app-debug.apk"), path.join(out, "tivibul.apk"));
  console.log("\nHazır: dist\\tivibul.apk");
}
