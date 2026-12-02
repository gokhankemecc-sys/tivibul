# tivibul

TV kanallarını bul ve izle. Tarayıcıda çalışan, bilgisayara uygulama olarak da kurulabilen bir canlı TV oynatıcı.

## Çalıştırma

```powershell
node serve.js
```

Sonra tarayıcıda **http://localhost:5173** adresini aç.

## Özellikler

- Açılışta Türkiye kanal listesini (iptv-org) otomatik yükler
- Kanal adıyla arama, kategoriye göre süzme
- ★ Favoriler ve 🕘 Son izlenenler
- Uygulamayı tekrar açınca son izlenen kanaldan devam eder
- Açılmayan kanalları ⚠ ile işaretler; üstteki ⚠ düğmesiyle gizlenebilir
- ⟳ düğmesi tüm kanalları tek seferde tarar ve hangilerinin açıldığını bulur
- ⚙ içinden istediğin ülkenin kanal listesini seçebilirsin
- Küçük pencerede izleme (resim içinde resim)
- Ses seviyesini hatırlar
- ⚙ ile başka bir M3U listesi (adres ya da dosya) yüklenebilir
- Chrome/Edge'de adres çubuğundaki kur simgesiyle uygulama olarak kurulabilir

## Android ve iOS

Uygulama [Capacitor](https://capacitorjs.com) ile telefon uygulamasına çevrildi. `android/` ve `ios/` klasörleri hazır projelerdir.

Web dosyalarında (`index.html`, `app.js`, `style.css`) bir değişiklik yaptıktan sonra telefona aktarmak için:

```powershell
npm run sync
```

### Android (Windows'ta yapılabilir)

Bu bilgisayarda kurulu olanlar: Android Studio, Java 21 (`C:\Program Files\Microsoft\jdk-21…`), Android SDK (`C:\Users\zcola\Android\Sdk`).

**Tek komutla APK:**

```powershell
npm run apk
```

APK dosyası `dist\tivibul.apk` olarak çıkar. Telefona kopyalayıp açarak kurabilirsin (telefonda "bilinmeyen kaynaklardan yükleme" izni istenir).

**İmzalı sürüm (arkadaşlarla paylaşmak / Google Play):**

```powershell
npm run apk:release
```

- `dist\tivibul-release.apk` → doğrudan paylaşılabilir, telefona kurulabilir
- `dist\tivibul-release.aab` → Google Play Console'a yüklenecek dosya

> ⚠️ **İmza anahtarını yedekle:** `android\tivibul-release.jks` ve `android\keystore.properties` dosyalarını güvenli bir yere (USB bellek, şifreli bulut) kopyala. Bu anahtar kaybolursa uygulamanın güncellemesini aynı adla yayınlayamazsın. Bu dosyaları kimseyle paylaşma.

**Telefonda nasıl davranır:**

- Geri tuşu: önce açık pencereyi kapatır → aramayı temizler → "Tümü"ye döner → en son uygulamadan çıkar
- Telefonu yan çevirince yayın tüm ekranı kaplar, saat/bildirim çubuğu gizlenir
- Uygulama arka plana geçince yayın durur, geri gelince devam eder

**Sanal telefonda (emülatör) denemek için:**

```powershell
& "C:\Users\zcola\Android\Sdk\emulator\emulator.exe" -avd tivibul_telefon
```

Telefon açılınca (yaklaşık 30–90 sn) APK'yı kur:

```powershell
& "C:\Users\zcola\Android\Sdk\platform-tools\adb.exe" install -r dist\tivibul.apk
```

**Android Studio ile:**

1. `npm run android` — proje Android Studio'da açılır.
2. İlk açılışta SDK yolu sorulursa `C:\Users\zcola\Android\Sdk` seç.
3. Telefonu USB ile bağla (Geliştirici seçenekleri → USB hata ayıklama açık) ya da sanal cihaz seç, ▶ Çalıştır'a bas.

> Not: Android Studio'nun kendi Java'sı (25) bu Gradle sürümüyle çalışmaz; proje `android/gradle.properties` içinde Java 21'i kullanacak şekilde ayarlı.

### iOS (Mac gerekir)

iOS uygulamaları yalnızca Mac'te Xcode ile derlenebilir.

1. Bu klasörü Mac'e kopyala, `npm install` çalıştır.
2. `npm run ios` — proje Xcode'da açılır.
3. **Signing & Capabilities** bölümünden Apple hesabını seç, iPhone'u bağla, ▶ Çalıştır'a bas.

### Simge ve açılış ekranı

`icon.svg` değişirse yeniden üret:

```powershell
node scripts/icons.js
```

```powershell
npx capacitor-assets generate --android --ios --iconBackgroundColor "#0f1115" --splashBackgroundColor "#0f1115"
```

### Ayarlar

- Uygulama kimliği: `com.tivibul.app` (`capacitor.config.json`)
- Android'de `http` yayınlar açık (`usesCleartextTraffic`), iOS'ta da `NSAppTransportSecurity` ile izin verildi.

## Klavye kısayolları

| Tuş | İşlev |
|---|---|
| ↑ / ↓ | Önceki / sonraki kanal |
| 0–9 | Kanal numarası yaz (kumanda gibi) |
| / | Aramaya git |
| F | Tam ekran |
| P | Küçük pencere |
| M | Sesi kapat / aç |

## Dosyalar

| Dosya | Görevi |
|---|---|
| `index.html` | Sayfa |
| `style.css` | Görünüm |
| `app.js` | Uygulamanın tüm işleyişi |
| `sw.js` | Uygulama olarak kurulabilmesi için önbellek |
| `manifest.json`, `icon.svg` | Uygulama adı ve simgesi |
| `serve.js` | Yerel sunucu |
| `capacitor.config.json` | Android/iOS uygulama ayarları |
| `android/`, `ios/` | Telefon uygulaması projeleri |
| `assets/` | Simge ve açılış ekranı kaynakları |
| `scripts/build.js` | Web dosyalarını `www/` klasörüne hazırlar |
| `scripts/icons.js` | `icon.svg`'den simgeleri üretir |

> Herkese açık listelerdeki bazı yayınlar zaman zaman kapanabilir; bu uygulamadan kaynaklanmaz.
