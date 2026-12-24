/** Kiralama taleplerinin tarih hesapları. Tarihler 'YYYY-AA-GG' metnidir, metin karşılaştırması sıralama verir. */

const TUR = 'KIRALAMA';
const SURE_BIRIMLERI = ['saat', 'gun', 'hafta', 'ay'];

const bugun = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

const gecerliTarih = (t) => {
  if (typeof t !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return false;
  const d = new Date(`${t}T00:00:00Z`);
  return !isNaN(d) && d.toISOString().slice(0, 10) === t;
};

/** Makinenin meşgul olduğu son gün (dahil). Saatlik iş, başladığı günü doldurur. */
function bitisTarihi(baslangic, sure, birim) {
  const d = new Date(`${baslangic}T00:00:00Z`);
  if (birim === 'ay') {
    const gun = d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth() + sure);
    if (d.getUTCDate() !== gun) d.setUTCDate(0); // 31 Ocak + 1 ay → Şubat sonu
    else d.setUTCDate(gun - 1);
  } else if (birim !== 'saat') {
    d.setUTCDate(d.getUTCDate() + sure * (birim === 'hafta' ? 7 : 1) - 1);
  }
  return d.toISOString().slice(0, 10);
}

const cakisir = (a, b) => a.baslangic_tarihi <= b.bitis_tarihi && b.baslangic_tarihi <= a.bitis_tarihi;

module.exports = { TUR, SURE_BIRIMLERI, bugun, gecerliTarih, bitisTarihi, cakisir };
