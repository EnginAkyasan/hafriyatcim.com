import { $, el, istek, cerceve, kullanici, jeton, girisGerekli, kesit, durum, ARAC, YUK, BIRIM, sayi, para, tarih, sade, yildiz, ilanTutari, fotoYolu, cizim, tost, hata, sor, mesgul, pencere } from './cekirdek.js';
cerceve();
const ana = $('#ana'), id = new URLSearchParams(location.search).get('id'), ben = jeton() ? kullanici() : null;
if (!id) location.replace('ilanlar.html'); else ciz().catch(yok);

function yok(e) {
  document.title = 'İlan bulunamadı | hafriyatcim.com';
  ana.replaceChildren(el('section', { class: 'bant ince' }, el('div', { class: 'ic' }, el('h1', {}, e.kod === 404 ? 'Bu ilan yayında değil' : 'İlan açılamadı'), el('p', {}, e.kod === 404 ? 'Kaldırılmış ya da bağlantısı değişmiş olabilir.' : e.message)), kesit()),
    el('div', { class: 'ic govde' }, el('a', { class: 'dugme koyu', href: 'ilanlar.html' }, 'İlanlara dön')));
}

async function ciz() {
  const i = await istek('/ilanlar/' + encodeURIComponent(id)), sahibi = ben?.id === i.user_id, talep = i.ilan_tipi !== 'TEKLIF', acik = i.durum === 'AKTIF';
  document.title = `${i.baslik || 'İlan'} | hafriyatcim.com`;
  const teklifler = sahibi || ben?.rol === 'ADMIN' ? (await istek('/teklifler/ilan/' + encodeURIComponent(id))).teklifler || [] : null;
  const bilgi = [['Makine', ARAC[i.arac_tipi] || 'Diğer'], ['Marka', [i.marka, i.model].filter(Boolean).join(' ')], ['Üretim yılı', i.uretim_yili], ['Konum', i.konum_dan || i.konum], ['Varış', i.konum_a], ['Malzeme', YUK[i.yuk_turu]],
    [talep ? 'Miktar' : 'Kapasite', i.miktar && `${sayi(i.miktar)} ${BIRIM[i.birim] || ''}`], ['Operatör', i.operatorlu ? (talep ? 'Operatörlü isteniyor' : 'Fiyata dahil') : talep ? null : 'Makineyle gelmiyor'],
    ['Başlangıç', i.baslama_tarihi && tarih(i.baslama_tarihi)], ['Bitiş', i.bitis_tarihi && tarih(i.bitis_tarihi)], ['İlan tarihi', tarih(i.created_at)]].filter(([, v]) => v);
  const hesap = i.fiyat && i.miktar && i.fiyat_birimi === i.birim ? para(i.fiyat * i.miktar) : null;

  ana.replaceChildren(
    el('section', { class: 'bant ince' }, el('div', { class: 'ic' }, el('a', { class: 'geri', href: 'ilanlar.html' }, 'Tüm ilanlar'), el('h1', {}, i.baslik || 'Başlıksız ilan'), el('p', {}, talep ? 'Bu iş için makine aranıyor.' : 'Bu makine kiralık.', acik ? '' : ' İlan artık teklif almıyor.')), kesit()),
    el('div', { class: 'ic govde detay' },
      el('div', { class: 'detay-sol' }, gorsel(i),
        el('section', { class: 'kutu' }, el('h2', {}, talep ? 'İşin ayrıntıları' : 'Makinenin ayrıntıları'), el('dl', { class: 'bilgi' }, bilgi.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, String(v))))),
          i.aciklama && el('p', { class: 'aciklama' }, i.aciklama)),
        teklifler && el('section', { class: 'kutu', id: 'teklifler' }, el('h2', {}, teklifler.length ? `Gelen teklifler (${teklifler.length})` : 'Gelen teklifler'),
          teklifler.length ? el('div', { class: 'satirlar' }, teklifler.map(t => teklifSatiri(t, i, sahibi && acik))) : el('p', {}, 'Henüz teklif gelmedi. Yeni teklif gelince panelinde ve SMS ile haber alırsın.'))),
      el('aside', { class: 'detay-sag' }, el('section', { class: 'kutu' }, el('p', { class: 'buyuk' }, ilanTutari(i)), hesap && el('p', {}, `Toplamı yaklaşık ${hesap}`),
        el('p', { class: 'ozellik', style: 'margin:12px 0 0' }, durum(i.durum), el('span', {}, i.teklif_sayisi ? `${i.teklif_sayisi} teklif aldı` : 'Henüz teklif yok')),
        el('p', { style: 'margin-top:12px' }, 'İlan sahibi: ', el('b', {}, i.musteri_ad || 'Bilinmiyor'))), eylem(i, { sahibi, talep, acik }))));
}

function gorsel(i) {
  const f = (i.fotograflar || []).map(fotoYolu).filter(Boolean), c = cizim(i.arac_tipi);
  if (!f.length) return c && el('figure', { class: 'gorsel' }, el('img', { src: c, alt: `${ARAC[i.arac_tipi]} çizimi` }), el('figcaption', {}, 'Temsili görsel. İlana fotoğraf eklenmemiş.'));
  const b = el('img', { src: f[0], alt: 'İlan fotoğrafı 1' });
  return el('figure', { class: 'gorsel' }, b, f.length > 1 && el('div', { class: 'kucukler' }, f.map((s, n) => el('button', { type: 'button', 'aria-label': `Fotoğraf ${n + 1}`, onclick: () => { b.src = s; b.alt = `İlan fotoğrafı ${n + 1}`; } }, el('img', { src: s, alt: '' })))));
}

function teklifSatiri(t, i, secilebilir) {
  return el('div', { class: 'satir' }, el('div', {}, el('p', { class: 'ozellik' }, el('b', {}, t.surucu_ad || t.gonderen_adi || 'Makine sahibi'), yildiz(t.surucu_rating)), t.arac_bilgisi && el('p', {}, t.arac_bilgisi), t.mesaj && el('p', {}, t.mesaj)),
    el('div', { class: 'satir-sag' }, el('span', { class: 'tutar' }, para(t.fiyat)), t.durum === 'BEKLIYOR' && secilebilir ? el('a', { class: 'dugme turuncu', href: 'odeme.html?' + new URLSearchParams({ tip: 'musteri', id: t.id, baslik: i.baslik || '', rota: [i.konum_dan, i.konum_a].filter(Boolean).join(' - ') }) }, 'İşi ver') : durum(t.durum)));
}

function eylem(i, { sahibi, talep, acik }) {
  if (sahibi) return el('section', { class: 'kutu' }, el('h2', {}, 'Bu ilan senin'), el('p', {}, talep ? 'Teklifi beğenince “İşi ver” de. Platform ücreti ödenince iş makine sahibine gider; o da ödeyince numaralarınız açılır.' : 'İlgilenenler sana mesajla ulaşır.'),
    acik && el('p', { style: 'margin-top:14px' }, el('button', { class: 'yazi kapat', type: 'button', onclick: async e => { const b = e.currentTarget; if (await sor('İlanı kaldır', 'İlan yayından kalkar ve yeni teklif alamaz.', 'İlanı kaldır')) mesgul(b, async () => { await istek('/ilanlar/' + i.id, { yontem: 'DELETE' }); tost('İlan kaldırıldı.'); await ciz(); }); } }, 'İlanı kaldır')));
  if (!acik) return null;
  if (!ben) return el('section', { class: 'kutu' }, el('h2', {}, talep ? 'Makinen mi var?' : 'Bu makine işine uyar mı?'), el('p', {}, talep ? 'Üye ol, bu işe ücretsiz teklif ver.' : 'Üye ol, makine sahibine yaz.'), el('div', { class: 'dugmeler', style: 'margin-top:16px' },
    el('a', { class: 'dugme turuncu', href: 'giris.html?' + new URLSearchParams({ tab: 'register', ...(talep ? { rol: 'surucu' } : {}), redirect: location.pathname + location.search }) }, 'Üye ol'), el('a', { class: 'dugme kenarli', href: 'giris.html?redirect=' + encodeURIComponent(location.pathname + location.search) }, 'Giriş yap')));
  if (!talep) return yaz(i);
  if (ben.rol !== 'SURUCU') return el('section', { class: 'kutu' }, el('p', {}, 'Teklifi yalnızca makine sahibi hesapları verebilir.'));
  const f = el('form', { class: 'form' }, el('label', { class: 'alan' }, 'Teklifin (₺, işin tamamı)', el('input', { name: 'fiyat', type: 'number', min: '1', step: 'any', inputmode: 'decimal', required: true })),
    el('label', { class: 'alan' }, 'Makinen', el('input', { name: 'arac', maxlength: '120', placeholder: 'Örnek: Ford Cargo 2520, 20 ton' })), el('label', { class: 'alan' }, 'Mesajın', el('textarea', { name: 'mesaj', maxlength: '1000', placeholder: 'Ne zaman başlayabilirsin?' })),
    el('button', { class: 'dugme turuncu tam' }, 'Teklifi gönder'));
  const k = el('section', { class: 'kutu', id: 'teklifVer' }, el('h2', {}, 'Teklif ver'), el('p', { style: 'margin:8px 0 16px' }, 'Teklif ücretsiz. Platform ücretini yalnızca iş sana verilirse ödersin.'), f);
  f.addEventListener('submit', e => { e.preventDefault(); mesgul($('button', f), async () => { await istek('/teklifler', { yontem: 'POST', veri: { ilan_id: i.id, fiyat: Number(f.fiyat.value), mesaj: f.mesaj.value.trim(), arac_bilgisi: f.arac.value.trim() } });
    k.replaceChildren(el('h2', {}, 'Teklifin gönderildi'), el('p', {}, 'İş sahibi kabul ederse sana haber veririz.'), el('p', { style: 'margin-top:14px' }, el('a', { class: 'dugme koyu', href: 'dashboard.html#teklifler' }, 'Tekliflerim'))); }); });
  return k;
}
function yaz(i) {
  const f = el('form', { class: 'form' }, el('label', { class: 'alan' }, 'Mesajın', el('textarea', { name: 'm', required: true, maxlength: '1000', value: `Merhaba, “${i.baslik || 'ilanındaki makine'}” için yazıyorum. ` })), el('button', { class: 'dugme turuncu tam' }, 'Mesajı gönder'));
  f.addEventListener('submit', e => { e.preventDefault(); mesgul($('button', f), async () => { await istek('/mesajlar', { yontem: 'POST', veri: { alici_id: i.user_id, icerik: f.m.value.trim() } }); location.href = 'dashboard.html#mesajlar/' + i.user_id; }); });
  return el('section', { class: 'kutu' }, el('h2', {}, 'Makine sahibine yaz'), el('p', { style: 'margin:8px 0 16px' }, 'İşin yerini, tarihini ve süresini yaz.'), f);
}
