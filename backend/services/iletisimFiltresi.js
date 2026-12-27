/**
 * Serbest metinde telefon ya da e-posta arar. İlanlarda, talep ve teklif notlarında kullanılır:
 * iletişim bilgisi, iki taraf da platform ücretini ödeyince açılır.
 *
 * Ölçü, fiyat aralığı ve tarih gibi sayılara takılmamak için rakam saymaz, numara biçimlerine bakar.
 * Kararlı birini durduramaz (örneğin "beş yüz otuz iki" diye okunuşunu yazanı); amaç kolay yolu kapatmaktır.
 */

const RAKAM = { sıfır: 0, sifir: 0, bir: 1, iki: 2, üç: 3, uc: 3, dört: 4, dort: 4, beş: 5, bes: 5, altı: 6, alti: 6, yedi: 7, sekiz: 8, dokuz: 9 };

const A = '[\\s.\\-()/_*,]{0,3}'; // rakam grupları arasındaki ayraç
const KALIPLAR = [
  // 0532 123 45 67, +90 (532) 1234567, 0212 555 44 33: başında 0 ya da 90 varsa gruplama serbest
  new RegExp(`(?<!\\d)(?:(?:\\+|00)?90|0)${A}[2-5]\\d{2}(?:${A}\\d){7}(?!\\d)`),
  // 532 123 45 67: başında 0 yoksa yalnızca alışılmış gruplama, yoksa fiyat aralıkları da takılır
  new RegExp(`(?<!\\d)5\\d{2}${A}\\d{3}${A}\\d{2}${A}\\d{2}(?!\\d)`),
  // 0 5 3 2 1 2 3 4 5 6 7, sıfır beş üç iki ...
  /(?<!\d)(?:\d[\s.\-()/_*,]{1,3}){9,}\d(?!\d)/,
  // ali@ornek.com, ali (at) ornek . com
  /[\p{L}\d_+-]\s*(?:@|[([]\s*at\s*[)\]])\s*[\p{L}\d-]+\s*(?:\.|[([]\s*(?:dot|nokta)\s*[)\]])\s*\p{L}{2,}/u,
];

function iletisimVar(...metinler) {
  return metinler.filter((m) => m != null).some((m) => {
    const metin = String(m).normalize('NFKC').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').replace(/[‐-―]/g, '-')
      .toLocaleLowerCase('tr').replace(/\p{L}+/gu, (k) => (Object.hasOwn(RAKAM, k) ? RAKAM[k] : k));
    return KALIPLAR.some((k) => k.test(metin));
  });
}

const hata = (nereye) => `${nereye} telefon numarası ya da e-posta yazma. İki taraf da platform ücretini ödeyince numaralar açılır.`;
const ILETISIM_HATASI = hata('Notuna');
const ILAN_ILETISIM_HATASI = hata('İlana');

module.exports = { iletisimVar, ILETISIM_HATASI, ILAN_ILETISIM_HATASI };
