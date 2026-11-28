// Kanal kaynakları (masaüstü sürümdeki src/sources.js ile aynı)
// Yalnızca herkese açık, ücretsiz ve yasal yayınları listeleyen topluluk projeleri.

export const COUNTRIES = [
  { code: 'tr', name: 'Türkiye', iptvOrg: ['tr'], freeTv: 'turkey' },
  { code: 'az', name: 'Azerbaycan', iptvOrg: ['az'], freeTv: 'azerbaijan' },
  { code: 'cy', name: 'Kıbrıs', iptvOrg: ['cy'], freeTv: 'cyprus' },
  { code: 'de', name: 'Almanya', iptvOrg: ['de'], freeTv: 'germany' },
  { code: 'gb', name: 'Birleşik Krallık', iptvOrg: ['uk'], freeTv: 'uk' },
  { code: 'fr', name: 'Fransa', iptvOrg: ['fr'], freeTv: 'france' },
  { code: 'it', name: 'İtalya', iptvOrg: ['it'], freeTv: 'italy' },
  { code: 'es', name: 'İspanya', iptvOrg: ['es'], freeTv: 'spain' },
  { code: 'nl', name: 'Hollanda', iptvOrg: ['nl'], freeTv: 'netherlands' },
  { code: 'be', name: 'Belçika', iptvOrg: ['be'], freeTv: 'belgium' },
  { code: 'at', name: 'Avusturya', iptvOrg: ['at'], freeTv: 'austria' },
  { code: 'ch', name: 'İsviçre', iptvOrg: ['ch'], freeTv: 'switzerland' },
  { code: 'pt', name: 'Portekiz', iptvOrg: ['pt'], freeTv: 'portugal' },
  { code: 'ie', name: 'İrlanda', iptvOrg: ['ie'], freeTv: 'ireland' },
  { code: 'gr', name: 'Yunanistan', iptvOrg: ['gr'], freeTv: 'greece' },
  { code: 'bg', name: 'Bulgaristan', iptvOrg: ['bg'], freeTv: 'bulgaria' },
  { code: 'ro', name: 'Romanya', iptvOrg: ['ro'], freeTv: 'romania' },
  { code: 'pl', name: 'Polonya', iptvOrg: ['pl'], freeTv: 'poland' },
  { code: 'cz', name: 'Çekya', iptvOrg: ['cz'], freeTv: 'czech_republic' },
  { code: 'sk', name: 'Slovakya', iptvOrg: ['sk'], freeTv: 'slovakia' },
  { code: 'hu', name: 'Macaristan', iptvOrg: ['hu'], freeTv: 'hungary' },
  { code: 'hr', name: 'Hırvatistan', iptvOrg: ['hr'], freeTv: 'croatia' },
  { code: 'si', name: 'Slovenya', iptvOrg: ['si'], freeTv: 'slovenia' },
  { code: 'rs', name: 'Sırbistan', iptvOrg: ['rs'], freeTv: 'serbia' },
  { code: 'ba', name: 'Bosna-Hersek', iptvOrg: ['ba'], freeTv: 'bosnia_and_herzegovina' },
  { code: 'al', name: 'Arnavutluk', iptvOrg: ['al'], freeTv: 'albania' },
  { code: 'mk', name: 'Kuzey Makedonya', iptvOrg: ['mk'], freeTv: 'north_macedonia' },
  { code: 'ua', name: 'Ukrayna', iptvOrg: ['ua'], freeTv: 'ukraine' },
  { code: 'dk', name: 'Danimarka', iptvOrg: ['dk'], freeTv: 'denmark' },
  { code: 'se', name: 'İsveç', iptvOrg: ['se'], freeTv: 'sweden' },
  { code: 'no', name: 'Norveç', iptvOrg: ['no'], freeTv: 'norway' },
  { code: 'fi', name: 'Finlandiya', iptvOrg: ['fi'], freeTv: 'finland' }
];

// TiviBul'un kendi ek kanal listeleri (GitHub deposunda; yayıncıların kendi
// sitelerinden veya resmi YouTube kanallarından alınan yayınlar). İlk sırada okunur.
const TIVIBUL_LISTS = COUNTRIES.map(c => c.code); // her ülkenin kendi listesi var (kanal-listesi/<kod>.m3u)
const TIVIBUL_REPO = 'gokhankemecc-sys/tivibul';

export function sourceUrlsFor(country) {
  const urls = [];
  if (TIVIBUL_LISTS.includes(country.code)) {
    urls.push(`https://raw.githubusercontent.com/${TIVIBUL_REPO}/main/kanal-listesi/${country.code}.m3u`);
    urls.push(`https://cdn.jsdelivr.net/gh/${TIVIBUL_REPO}@main/kanal-listesi/${country.code}.m3u`);
  }
  for (const cc of country.iptvOrg) {
    urls.push(`https://iptv-org.github.io/iptv/countries/${cc}.m3u`);
    urls.push(`https://cdn.jsdelivr.net/gh/iptv-org/iptv@gh-pages/countries/${cc}.m3u`);
    urls.push(`https://raw.githubusercontent.com/iptv-org/iptv/master/streams/${cc}.m3u`);
  }
  if (country.freeTv) {
    urls.push(`https://raw.githubusercontent.com/Free-TV/IPTV/master/playlists/playlist_${country.freeTv}.m3u8`);
    urls.push(`https://cdn.jsdelivr.net/gh/Free-TV/IPTV@master/playlists/playlist_${country.freeTv}.m3u8`);
  }
  return urls;
}
