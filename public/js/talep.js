/* Kiralık makine talepleri: ilan sayfası ve panel aynı satırı ve formu kullanır. */
import { $, el, istek, secenekler, BIRIM, sayi, para, tarih, yildiz, durum, tost, sor, mesgul } from './cekirdek.js';
import { ILLER, ILCELER } from './listeler.js';

const SURE = { saat: 'saat', gun: 'gün', hafta: 'hafta', ay: 'ay' }, yerelBugun = () => new Date().toLocaleDateString('sv-SE');
export const talepler = ilan => istek('/talepler/benim' + (ilan ? '?ilan_id=' + encodeURIComponent(ilan) : '')).then(d => d.talepler);
/* "3 Ocak - 7 Ocak, 5 gün" */
export const donem = t => { const gun = d => tarih(d + 'T12:00:00'), a = gun(t.baslangic_tarihi), b = gun(t.bitis_tarihi); return `${a === b ? a : `${a} - ${b}`}, ${sayi(t.sure)} ${BIRIM[t.sure_birimi] || ''}`; };
export const odemeYolu = t => 'odeme.html?' + new URLSearchParams({ tip: 'musteri', id: t.id, baslik: t.ilan_baslik || '', rota: `${t.is_yeri}, ${donem(t)}` });

/* gelen: satırı makine sahibi görüyor. yenile: işlemden sonra listeyi tazeler. */
export function talepSatiri(t, { gelen, yenile, baslikli = true }) {
  const yap = (yol, veri) => istek(`/talepler/${t.id}/${yol}`, { yontem: 'PUT', veri }).then(d => { tost(d.mesaj); return yenile(); });
  const kapat = (yazi, baslik, metin, yol) => el('button', { class: 'yazi kapat', type: 'button', onclick: async e => { const b = e.currentTarget; if (await sor(baslik, metin, baslik)) mesgul(b, () => yap(yol)); } }, yazi);
  const kabul = el('button', { class: 'dugme turuncu', type: 'button', onclick: () => mesgul(kabul, async () => {
    try { await yap('onay', {}); } catch (x) { if (x.veri?.kod !== 'CAKISMA') throw x; if (await sor('Tarihler çakışıyor', x.message + ' İkisini de yapabileceksen kabul et.', 'Yine de kabul et')) await yap('onay', { yine_de: true }); }
  }) }, 'Kabul et');
  const E = [], acik = ['BEKLIYOR', 'ONAY'].includes(t.durum);
  if (gelen && acik) { E.push(kapat(t.durum === 'ONAY' ? 'Kabulü geri al' : 'Reddet', t.durum === 'ONAY' ? 'Kabulü geri al' : 'Talebi reddet', `${t.karsi_ad || 'İş sahibi'} talebinin reddedildiğini görecek.`, 'red')); if (t.durum === 'BEKLIYOR') E.push(kabul); }
  if (!gelen && acik) { E.push(kapat('Vazgeç', 'Talepten vazgeç', 'Makine sahibine haber verilir. İstersen sonra yeni talep gönderebilirsin.', 'vazgec')); if (t.durum === 'ONAY') E.push(el('a', { class: 'dugme turuncu', href: odemeYolu(t) }, 'Ücreti öde')); }
  const hal = t.durum === 'ONAY' ? durum(gelen ? 'ONAY_GELEN' : 'ONAY') : t.durum === 'BEKLIYOR' && gelen ? null : durum(t.durum);
  return el('div', { class: 'satir' },
    el('div', {}, baslikli && el('b', {}, el('a', { href: 'ilan-detay.html?id=' + encodeURIComponent(t.ilan_id) }, t.ilan_baslik || 'İlan')), el('p', { class: 'ozellik' }, el(baslikli ? 'span' : 'b', {}, t.karsi_ad || (gelen ? 'İş sahibi' : 'Makine sahibi')), yildiz(t.karsi_rating)), el('p', {}, donem(t)), el('p', {}, t.is_yeri), t.mesaj && el('p', { class: 'not' }, t.mesaj)),
    el('div', { class: 'satir-sag' }, t.fiyat && el('span', { class: 'tutar' }, para(t.fiyat), ' ', el('small', {}, 'tahmini kira')), hal, E.length ? el('div', { class: 'dugmeler' }, E) : null));
}

export function talepFormu(i, gonderildi) {
  const ilk = SURE[i.fiyat_birimi] ? i.fiyat_birimi : 'gun', il = el('select', { name: 'il', 'aria-label': 'İl', required: true }, el('option', { value: '' }, 'İl seç'), ILLER.map(x => el('option', { value: x }, x))), ilce = el('select', { name: 'ilce', 'aria-label': 'İlçe', disabled: true }, el('option', { value: '' }, 'İlçe')), tahmin = el('p', { role: 'status' });
  const f = el('form', { class: 'form' }, el('label', { class: 'alan' }, 'Ne zaman başlasın?', el('input', { name: 'tarih', type: 'date', min: yerelBugun(), value: yerelBugun(), required: true })),
    el('div', { class: 'alan', role: 'group', 'aria-label': 'Süre' }, el('span', {}, 'Ne kadar süre?'), el('div', { class: 'yanyana' }, el('input', { name: 'sure', type: 'number', min: '1', max: '365', step: '1', inputmode: 'numeric', 'aria-label': 'Süre', value: '1', required: true }), el('select', { name: 'birim', 'aria-label': 'Süre birimi', value: ilk }, secenekler(SURE)))),
    el('div', { class: 'alan', role: 'group', 'aria-label': 'İşin yeri' }, el('span', {}, 'İş nerede?'), el('div', { class: 'yanyana' }, il, ilce)),
    el('label', { class: 'alan' }, 'İşi anlat (istersen)', el('textarea', { name: 'mesaj', maxlength: '1000', placeholder: 'Yapılacak iş, zemin, sahaya giriş' })), tahmin, el('button', { class: 'dugme turuncu tam' }, 'Makineyi iste'));
  const hesapla = () => { const n = Number(f.sure.value); tahmin.textContent = i.fiyat && f.birim.value === i.fiyat_birimi && n > 0 ? `Tahmini kira: ${para(i.fiyat * n)}` : ''; tahmin.hidden = !tahmin.textContent; };
  il.addEventListener('change', () => { const l = ILCELER[il.value] || []; ilce.replaceChildren(el('option', { value: '' }, 'İlçe'), ...l.map(x => el('option', { value: x }, x))); ilce.disabled = !l.length; });
  f.addEventListener('input', hesapla); hesapla();
  f.addEventListener('submit', e => { e.preventDefault(); mesgul($('button', f), async () => { await istek('/talepler', { yontem: 'POST', veri: { ilan_id: i.id, baslangic_tarihi: f.tarih.value, sure: Number(f.sure.value), sure_birimi: f.birim.value, il: il.value, ilce: ilce.value, mesaj: f.mesaj.value } }); tost('Talebin gönderildi.'); await gonderildi(); }); });
  return el('section', { class: 'kutu', id: 'talep' }, el('h2', {}, 'Bu makineyi iste'), el('p', { style: 'margin:8px 0 16px' }, 'Talep ücretsiz. Makine sahibi kabul ederse iki taraf da platform ücretini öder, numaralarınız açılır.'), f);
}
