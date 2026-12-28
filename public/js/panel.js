/* Tek panel: iş sahibi, makine sahibi ve yönetici aynı sayfayı kullanır, bölümler role göre açılır. */
import { $, $$, el, istek, cerceve, kullanici, kullaniciYaz, girisGerekli, cikis, soket, durum, ROL, ARAC, BIRIM, sayi, para, tarih, sade, yildiz, ilanTutari, ilanResmi, ilanOzellik, tost, hata, sor, pencere, mesgul, gelenSayisi } from './cekirdek.js';
import { talepler, talepSatiri, donem } from './talep.js';

let ben, io, okunmamis = 0, sira = 0;
const alan = $('#alan'), kutu = (b, ...c) => el('section', { class: 'kutu' }, b && el('h2', {}, b), ...c), bos = (m, ...c) => el('p', { class: 'bos' }, m, ' ', ...c), a = (h, m, c) => el('a', { href: h, class: c }, m);
const yol = s => s.kiralama ? s.baslangic_konum : [s.ilan_yuklenecek || s.baslangic_konum || s.konum_dan, s.ilan_teslim || s.hedef_konum || s.konum_a].filter(Boolean).join(' - '), odemeYolu = (tip, id, baslik, rota) => 'odeme.html?' + new URLSearchParams({ tip, id, baslik: baslik || '', rota: rota || '' });
const isler = async () => (await istek('/siparisler/benim?limit=100')).siparisler;

async function basla() {
  ben = kullanici();
  try { ben = (await istek('/auth/me')).kullanici; kullaniciYaz(ben); } catch (e) { cerceve(); alan.append(bos(e.message)); return; }
  cerceve(); const is = ben.rol === 'MUSTERI', yon = ben.rol === 'ADMIN';
  $('#ad').textContent = `Merhaba ${ben.ad?.split(' ')[0] || ''}`.trim();
  const S = [['genel', 'Özet'], !yon && ['ilanlar', 'İlanlarım'], !yon && ['teklifler', 'Teklif ve talepler'], !yon && ['isler', 'İşlerim'], yon && ['kullanicilar', 'Kullanıcılar'], yon && ['tumIlanlar', 'İlanlar'], yon && ['tumIsler', 'İşler'], yon && ['iadeler', 'İadeler'], ['mesajlar', 'Mesajlar'], ['bildirimler', 'Bildirimler']].filter(Boolean);
  $('#sekmeler').append(...S.map(([k, t]) => el('a', { href: '#' + k, 'data-k': k }, t)), a('profil.html', 'Profilim'), el('button', { type: 'button', onclick: cikis }, 'Çıkış yap'));
  addEventListener('hashchange', yonlendir); yonlendir(); rozet();
  io = await soket(); if (!io) return;
  io.on('yeni_bildirim', v => { rozet(); if (v?.tip !== 'YENI_MESAJ' && v?.baslik !== 'Yeni mesaj') { tost(v?.baslik || 'Yeni bildirimin var.'); if (acik() !== 'mesajlar') yonlendir(); } });
  io.on('yeni_mesaj', m => { if (alan.dataset.kisi === m.gonderen_id) { mesajEkle(m); istek('/mesajlar/' + m.gonderen_id).then(rozet).catch(() => {}); } else { tost(`${m.gonderen_ad} sana yazdı.`); rozet(); if (acik() === 'mesajlar' && !alan.dataset.kisi) yonlendir(); } });
  io.on('mesaj_gonderildi', m => { if (alan.dataset.kisi === m.alici_id) mesajEkle(m); }); io.on('hata', e => hata({ message: e.mesaj }));
  for (const o of ['siparis_durum', 'siparis_tamamlandi', 'tamamla_onay_bekleniyor']) io.on(o, () => { if (['isler', 'genel'].includes(acik())) yonlendir(); });
}
const acik = () => location.hash.slice(1).split('/')[0] || 'genel';
async function yonlendir() {
  const n = ++sira, [k, p] = [acik(), location.hash.split('/')[1]], f = BOLUM[k] ? k : 'genel'; delete alan.dataset.kisi;
  $$('#sekmeler a[data-k]').forEach(x => x.toggleAttribute('aria-current', x.dataset.k === f)); $('#sekmeler [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  alan.setAttribute('aria-busy', 'true');
  try { const c = await BOLUM[f](p); if (n === sira) alan.replaceChildren(...[c].flat().filter(Boolean)); if (n === sira && f === 'mesajlar') sonaKay(); } catch (e) { if (n === sira) alan.replaceChildren(bos(e.message, el('button', { class: 'yazi', type: 'button', onclick: yonlendir }, 'Tekrar dene'))); }
  if (n === sira) alan.removeAttribute('aria-busy');
}
async function rozet() { try { const [m, b] = await Promise.all([istek('/mesajlar/bildirimler/okunmamis'), istek('/bildirimler?limit=1')]); for (const [k, n] of [['mesajlar', m.okunmamis_sayi], ['bildirimler', b.okunmamis]]) { const s = $(`[data-k=${k}]`); s.querySelector('b')?.remove(); if (n) s.append(el('b', { 'aria-label': `${n} okunmamış` }, String(n))); } } catch {} }

const BOLUM = {
  async genel() {
    if (ben.rol === 'ADMIN') { const d = await istek('/admin/istatistik'), s = (t, l) => kutu(t, el('dl', { class: 'bilgi' }, l.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))));
      return [s('Kullanıcılar', [['Toplam', sayi(d.kullanicilar.toplam)], ['İş sahibi', sayi(d.kullanicilar.musteri)], ['Makine sahibi', sayi(d.kullanicilar.surucu)]]), s('İlanlar', [['Toplam', sayi(d.ilanlar.toplam)], ['Yayında', sayi(d.ilanlar.aktif)]]), s('İşler', [['Toplam', sayi(d.siparisler.toplam)], ['Bu ay', sayi(d.siparisler.bu_ay)], ['Biten', sayi(d.siparisler.tamamlanan)]]), s('Platform ücreti', [['Alınan toplam, KDV dahil', para(d.finans.toplam_ciro)]])]; }
    const is = ben.rol === 'MUSTERI', [i, t, k] = await Promise.all([isler(), istek(is ? '/teklifler/musteri' : '/teklifler/benim').then(d => d.teklifler), talepler()]), surec = i.filter(s => !['TAMAMLANDI', 'IPTAL'].includes(s.durum)), yeni = is ? t.filter(x => x.durum === 'BEKLIYOR') : [], sirada = k.filter(x => x.durum === (is ? 'ONAY' : 'BEKLIYOR'));
    return [el('div', { class: 'dugmeler', style: 'margin-bottom:18px' }, a('ilan.html?tip=' + (is ? 'TALEP' : 'TEKLIF'), is ? 'Yeni iş ilanı' : 'Makineni ilana koy', 'dugme turuncu'), !is && a('ilanlar.html?ilan_tipi=TALEP', 'İş bul', 'dugme koyu')),
      surec.length ? el('div', {}, surec.map(isKarti)) : null,
      sirada.length ? kutu(is ? 'Kabul edilen taleplerin' : 'Yanıtını bekleyen talepler', el('div', { class: 'satirlar' }, sirada.slice(0, 5).map(talepS)), sirada.length > 5 && el('p', { style: 'margin-top:14px' }, a('#teklifler', `Tüm talepler (${sirada.length})`))) : null,
      yeni.length ? kutu('Yanıtını bekleyen teklifler', el('div', { class: 'satirlar' }, yeni.slice(0, 5).map(teklif)), yeni.length > 5 && el('p', { style: 'margin-top:14px' }, a('#teklifler', `Tüm teklifler (${yeni.length})`))) : null,
      !surec.length && !yeni.length && !sirada.length ? kutu('Şu an bekleyen bir şey yok', el('p', {}, is ? 'İş ilanına gelen teklifler ve kabul edilen makine taleplerin burada görünür.' : 'Makinene talep geldiğinde ya da verdiğin teklif kabul edildiğinde burada görürsün.')) : null];
  },
  async ilanlar() {
    const l = (await istek('/ilanlar/benim/liste?limit=100')).ilanlar; if (!l.length) return bos('Henüz ilanın yok.', a('ilan.html', 'İlk ilanını ver'));
    return el('div', { class: 'ilanlar' }, l.map(i => el('article', { class: 'ilan' }, ilanResmi(i), el('div', { class: 'orta' }, el('h3', {}, a('ilan-detay.html?id=' + i.id, i.baslik || 'Başlıksız ilan')), ilanOzellik(i), el('p', { class: 'ozellik' }, durum(i.durum), el('span', {}, gelenSayisi(i)))),
      el('div', { class: 'sag' }, ilanTutari(i), i.durum === 'AKTIF' && el('button', { class: 'yazi kapat', type: 'button', onclick: async e => { const b = e.currentTarget; if (await sor('İlanı kaldır', `“${i.baslik}” yayından kalkar ve yeni ${i.ilan_tipi === 'TEKLIF' ? 'talep' : 'teklif'} alamaz.`, 'İlanı kaldır')) mesgul(b, async () => { await istek('/ilanlar/' + i.id, { yontem: 'DELETE' }); tost('İlan kaldırıldı.'); yonlendir(); }); } }, 'İlanı kaldır')))));
  },
  async teklifler() {
    const is = ben.rol === 'MUSTERI', [l, k] = await Promise.all([istek(is ? '/teklifler/musteri' : '/teklifler/benim').then(d => d.teklifler), talepler()]), liste = (x, s, m, h, t) => x.length ? el('div', { class: 'satirlar' }, x.map(s)) : el('p', {}, m, ' ', a(h, t));
    const T = kutu(is ? 'İşlerine gelen teklifler' : 'Verdiğin teklifler', is ? liste(l, teklif, 'Henüz teklif gelmedi.', 'ilan.html?tip=TALEP', 'İş ilanı ver') : liste(l, teklif, 'Henüz teklif vermedin.', 'ilanlar.html?ilan_tipi=TALEP', 'Makine arayan işlere bak')),
      K = kutu(is ? 'İstediğin makineler' : 'Makinene gelen talepler', is ? liste(k, talepS, 'Henüz makine istemedin.', 'ilanlar.html?ilan_tipi=TEKLIF', 'Kiralık makinelere bak') : liste(k, talepS, 'Henüz talep gelmedi.', 'ilan.html?tip=TEKLIF', 'Makineni ilana koy'));
    return is ? [T, K] : [K, T];
  },
  async isler() { const l = await isler(); return l.length ? l.map(isKarti) : bos('Anlaştığın işler burada görünür.', ben.rol === 'SURUCU' ? a('ilanlar.html?ilan_tipi=TALEP', 'İş bul') : a('ilan.html', 'İlan ver')); },
  async mesajlar(kisi) {
    const { sohbetler: l } = await istek('/mesajlar/sohbet/liste'); let sag;
    if (kisi) { const d = await istek('/mesajlar/' + encodeURIComponent(kisi)), f = el('form', { class: 'yazis-form' }, el('input', { class: 'giri', name: 'm', 'aria-label': 'Mesajın', placeholder: 'Mesajını yaz', maxlength: '1000', autocomplete: 'off', required: true }), el('button', { class: 'dugme turuncu' }, 'Gönder'));
      f.addEventListener('submit', async e => { e.preventDefault(); const m = f.m.value.trim(); if (!m) return; f.m.value = ''; if (io?.connected) return io.emit('mesaj_gonder', { alici_id: kisi, icerik: m }); try { await istek('/mesajlar', { yontem: 'POST', veri: { alici_id: kisi, icerik: m } }); mesajEkle({ icerik: m, gonderen_id: ben.id, created_at: new Date().toISOString() }); } catch (x) { f.m.value = m; hata(x); } });
      alan.dataset.kisi = kisi; rozet(); const s = l.find(x => x.diger_user_id === kisi); if (s) s.okunmamis = 0;
      sag = el('section', { class: 'kutu yazis' }, el('div', { class: 'yazis-ust' }, a('#mesajlar', 'Tüm sohbetler', 'yazis-geri'), el('h2', {}, d.karsi_kullanici.ad)), el('div', { class: 'baloncuklar', id: 'baloncuklar', role: 'log', tabindex: '0', 'aria-label': 'Mesajlar' }, d.mesajlar.map(balon)), f); }
    if (!l.length && !kisi) return bos('Henüz mesajın yok. İş ya da ilan üzerinden karşı tarafa yazdığında sohbet burada başlar.');
    return el('div', { class: 'sohbet' + (kisi ? ' acik' : '') }, el('nav', { class: 'kisiler', 'aria-label': 'Sohbetler' }, l.map(s => el('a', { href: '#mesajlar/' + s.diger_user_id, 'aria-current': s.diger_user_id === kisi ? 'true' : null }, el('b', {}, s.diger_ad), el('small', {}, tarih(s.son_mesaj_tarih)), el('span', {}, s.son_mesaj || ''), s.okunmamis ? el('i', { 'aria-label': `${s.okunmamis} okunmamış` }, String(s.okunmamis)) : null))), sag || el('p', { class: 'bos sohbet-bos' }, 'Okumak için bir sohbet seç.'));
  },
  async bildirimler() {
    const d = await istek('/bildirimler?limit=50'); if (!d.bildirimler.length) return bos('Henüz bildirimin yok.');
    const git = { ISI_AL_DAVETI: '#isler', YENI_TEKLIF: '#teklifler', TEKLIF_RED: '#teklifler', KIRALAMA_TALEBI: '#teklifler', TALEP_ONAY: '#teklifler', TALEP_RED: '#teklifler', IADE_ELLE: '#iadeler', YENI_MESAJ: '#mesajlar', SIPARIS_DURUM: '#isler', IS_TAMAMLANDI: '#isler', YENI_PUAN: 'profil.html' };
    return kutu(null, d.okunmamis ? el('p', { style: 'margin-bottom:14px' }, el('button', { class: 'yazi', type: 'button', onclick: e => mesgul(e.currentTarget, async () => { await istek('/bildirimler/tumunu-oku', { yontem: 'PUT' }); rozet(); yonlendir(); }) }, 'Tümünü okundu say')) : null,
      el('div', { class: 'satirlar' }, d.bildirimler.map(b => el('div', { class: 'satir' + (b.okundu ? '' : ' yeni') }, el('div', {}, el('b', {}, sade(b.baslik)), el('p', {}, sade(b.icerik))), el('div', { class: 'satir-sag' }, el('span', {}, tarih(b.created_at, true)), el('a', { href: git[b.turu] || '#isler', onclick: () => { if (!b.okundu) istek(`/bildirimler/${b.id}/oku`, { yontem: 'PUT' }).then(rozet).catch(() => {}); } }, 'Aç'))))));
  },
  kullanicilar: () => tablo('/admin/kullanicilar', 'kullanicilar', ['Ad', 'E-posta', 'Telefon', 'Hesap', 'Üyelik', ''], k => [k.ad, k.email, k.telefon, ROL[k.rol] || k.rol, tarih(k.created_at), k.id === ben.id ? '' : el('button', { class: 'yazi' + (k.aktif ? ' kapat' : ''), type: 'button', onclick: async e => { const b = e.currentTarget; if (!k.aktif || await sor('Hesabı kapat', `${k.ad} siteye giriş yapamaz. İstediğinde yeniden açabilirsin.`, 'Hesabı kapat')) mesgul(b, async () => { const d = await istek(`/admin/kullanicilar/${k.id}/aktif`, { yontem: 'PUT' }); tost(d.mesaj); yonlendir(); }); } }, k.aktif ? 'Hesabı kapat' : 'Hesabı aç')]),
  tumIlanlar: () => tablo('/admin/ilanlar', 'ilanlar', ['İlan', 'Sahibi', 'Makine', 'Teklif', 'Durum', ''], i => [a('ilan-detay.html?id=' + i.id, i.baslik || 'Başlıksız'), i.musteri_ad, ARAC[i.arac_tipi] || '', String(i.teklif_sayisi), durum(i.durum), el('button', { class: 'yazi kapat', type: 'button', onclick: async e => { const b = e.currentTarget; if (await sor('İlanı kalıcı olarak sil', `“${i.baslik}” geri getirilemez.`, 'Kalıcı olarak sil')) mesgul(b, async () => { await istek('/admin/ilanlar/' + i.id, { yontem: 'DELETE' }); tost('İlan silindi.'); yonlendir(); }); } }, 'Sil')]),
  tumIsler: () => tablo('/admin/siparisler', 'siparisler', ['İş', 'İş sahibi', 'Makine sahibi', 'Durum', 'Tarih'], s => [s.ilan_baslik || s.id.slice(0, 8), odedi(s.musteri_ad, s.musteri_odeme_durumu), odedi(s.surucu_ad, s.surucu_odeme_durumu, s.durum === 'IPTAL'), durum(s.durum, true), tarih(s.created_at || s.musteri_odeme_tarihi)]),
  iadeler: () => tablo('/admin/iadeler', 'iadeler', ['Kime', 'Tutar', 'Neden', 'Durum', 'Tarih', ''], i => [i.kullanici_ad, para(i.tutar), i.sebep === 'SURE_DOLDU' ? 'Makine sahibi ödemedi' : 'Kapanmış işe ödeme', [durum(i.durum === 'BEKLIYOR' ? 'ISLENIYOR' : i.durum), i.hata && el('small', { style: 'display:block' }, `Ödeme ${i.odeme_id}: ${i.hata}`)], tarih(i.created_at, true), i.durum === 'ELLE' && el('div', { class: 'dugmeler' }, el('button', { class: 'yazi', type: 'button', onclick: e => iadeIslem(e.currentTarget, i, 'tekrar') }, 'Yeniden dene'),
    el('button', { class: 'yazi', type: 'button', onclick: async e => { const b = e.currentTarget; if (await sor('İade yapıldı mı?', `${i.kullanici_ad || 'Kullanıcı'} için ${para(i.tutar)} iadeyi iyzico panelinde gördüysen işaretle. Kullanıcıya haber gider.`, 'Evet, iade yapıldı')) iadeIslem(b, i, 'tamam'); } }, 'Elle yapıldı'))]),
};
const iadeIslem = (b, i, yol) => mesgul(b, async () => { const d = await istek(`/admin/iadeler/${encodeURIComponent(i.id)}/${yol}`, { yontem: 'PUT' }); tost(d.mesaj); yonlendir(); });

const odedi = (ad, d, kapali) => [ad || '', el('br'), el('small', {}, { ODENDI: 'Ücreti ödedi', IADE_BEKLIYOR: 'İade ediliyor', IADE_EDILDI: 'İade edildi' }[d] || (kapali ? 'Ödemedi' : 'Ödeme bekleniyor'))];
async function tablo(yol, k, bas, sat) {
  const govde = el('tbody'), daha = el('button', { class: 'dugme koyu', type: 'button', style: 'margin-top:18px' }, 'Daha fazla'); let s = 0;
  const getir = async () => { const d = await istek(`${yol}?page=${++s}&limit=25`); govde.append(...d[k].map(x => el('tr', {}, sat(x).map(h => el('td', {}, h || ''))))); daha.hidden = s >= d.toplam_sayfa; return d.toplam; };
  daha.addEventListener('click', () => mesgul(daha, getir)); return await getir() ? el('section', { class: 'kutu' }, el('div', { class: 'tablo' }, el('table', {}, el('thead', {}, el('tr', {}, bas.map(b => el('th', { scope: 'col' }, b)))), govde)), daha) : bos('Kayıt yok.');
}
const balon = m => el('div', { class: 'balon' + (m.gonderen_id === ben.id ? ' benim' : ''), title: tarih(m.created_at, true) }, m.icerik), sonaKay = () => { const b = $('#baloncuklar'); if (b) b.scrollTop = b.scrollHeight; };
function mesajEkle(m) { $('#baloncuklar')?.append(balon(m)); sonaKay(); }

const talepS = t => talepSatiri(t, { gelen: ben.rol === 'SURUCU', yenile: yonlendir });
function teklif(t) {
  const is = ben.rol === 'MUSTERI';
  return el('div', { class: 'satir' }, el('div', {}, el('b', {}, a('ilan-detay.html?id=' + t.ilan_id, t.ilan_baslik || 'İlan')), is ? el('p', { class: 'ozellik' }, el('span', {}, t.gonderen_adi || 'Makine sahibi'), yildiz(t.gonderen_rating)) : el('p', {}, yol(t)), t.arac_bilgisi && el('p', {}, t.arac_bilgisi), t.mesaj && el('p', {}, t.mesaj)),
    el('div', { class: 'satir-sag' }, el('span', { class: 'tutar' }, para(t.fiyat)), is && t.durum === 'BEKLIYOR' ? el('div', { class: 'dugmeler' }, el('button', { class: 'yazi kapat', type: 'button', onclick: async e => { const b = e.currentTarget; if (await sor('Teklifi reddet', `${t.gonderen_adi || 'Makine sahibi'} bu ilan için yeniden teklif veremez.`, 'Teklifi reddet')) mesgul(b, async () => { await istek(`/teklifler/${t.id}/red`, { yontem: 'PUT' }); tost('Teklif reddedildi.'); yonlendir(); }); } }, 'Reddet'), a(odemeYolu('musteri', t.id, t.ilan_baslik), 'İşi ver', 'dugme turuncu')) : durum(t.durum)));
}

const ADIM = [['BEKLIYOR_SURUCU', 'Anlaşma'], ['AKTIF', 'Numaralar açık'], ['YOLA_CIKTI', 'Sahada'], ['TESLIM_EDILDI', 'İş bitti'], ['TAMAMLANDI', 'Onaylandı']];
function isKarti(s) {
  const is = s.musteri_id === ben.id, ad = is ? s.surucu_ad : s.musteri_ad, tel = is ? s.surucu_telefon : s.musteri_telefon, kisi = is ? s.surucu_id : s.musteri_id, n = Math.max(0, ADIM.findIndex(([k]) => k === (s.durum === 'MOLA_VERDI' ? 'YOLA_CIKTI' : s.durum))), onayim = is ? s.musteri_onay : s.surucu_onay;
  const gec = (d, m, c = 'dugme koyu') => el('button', { class: c, type: 'button', onclick: async e => { const b = e.currentTarget; if (d !== 'TESLIM_EDILDI' || await sor('İş bitti mi?', 'İş sahibinden onay istenecek. Bu adım geri alınmaz.', 'Evet, iş bitti')) mesgul(b, async () => { await istek(`/siparisler/${s.id}/durum`, { yontem: 'PUT', veri: { durum: d } }); yonlendir(); }); } }, m);
  const E = [], sonO = s.son_odeme_tarihi ? tarih(s.son_odeme_tarihi, true) : '';
  if (s.iptal_nedeni === 'SURUCU_ODEMEDI') E.push(el('p', { class: 'tam' }, !is ? 'Ücretini süresinde ödemediğin için bu iş kapandı.' : `Makine sahibi süresinde ödemedi. ${s.musteri_odeme_durumu === 'IADE_EDILDI' ? 'Ücretinin tamamı iade edildi. Kartına yansıması bankana göre 5-10 iş günü sürebilir.' : 'Ücretinin tamamı kartına iade ediliyor.'}`), is && a(s.kiralama ? 'ilanlar.html?ilan_tipi=TEKLIF' : '#teklifler', s.kiralama ? 'Başka makine bul' : 'Diğer tekliflere bak', 'dugme koyu'));
  if (s.durum === 'BEKLIYOR_SURUCU') E.push(is ? el('p', { class: 'tam' }, `Ödemen alındı. Makine sahibi de ödeyince numaralarınız açılacak.${sonO && ` ${sonO} tarihine kadar ödemezse ücretinin tamamı iade edilir.`}`) : [el('p', { class: 'tam' }, `İş sahibi ${s.kiralama ? '' : 'seni seçti ve '}ödemesini yaptı. İşi alınca numaralarınız açılır.${sonO && ` Son ödeme: ${sonO}.`}`), a(odemeYolu('surucu', s.id, s.ilan_baslik, yol(s)), 'İşi al', 'dugme turuncu')]);
  if (!is && ['AKTIF', 'MOLA_VERDI'].includes(s.durum)) E.push(gec('YOLA_CIKTI', s.durum === 'AKTIF' ? 'Yola çıktım' : 'Devam ediyorum', 'dugme turuncu'));
  if (!is && s.durum === 'YOLA_CIKTI') E.push(gec('TESLIM_EDILDI', 'İş bitti', 'dugme turuncu'), gec('MOLA_VERDI', 'Mola verdim'));
  if (s.durum === 'TESLIM_EDILDI') E.push(onayim ? el('p', {}, 'Onayın alındı, karşı taraf bekleniyor.') : el('button', { class: 'dugme turuncu', type: 'button', onclick: e => mesgul(e.currentTarget, async () => { const d = await istek(`/siparisler/${s.id}/tamamla`, { yontem: 'PUT', veri: { onay: true } }); tost(d.mesaj); yonlendir(); }) }, 'İşin bittiğini onayla'));
  if (tel) E.push(a('tel:' + tel, `Ara: ${tel}`, 'dugme koyu')); if (['AKTIF', 'YOLA_CIKTI', 'MOLA_VERDI'].includes(s.durum)) E.push(a('takip.html?siparis=' + s.id, is ? 'Haritada izle' : 'Konum paylaş', 'dugme kenarli'));
  if (s.iletisim_acildi) E.push(a('#mesajlar/' + kisi, 'Mesaj yaz', 'dugme kenarli')); if (['TESLIM_EDILDI', 'TAMAMLANDI'].includes(s.durum)) E.push(puanDugmesi(s, ad));
  return el('section', { class: 'kutu is' }, el('div', { class: 'is-ust' }, el('div', {}, el('h2', {}, s.ilan_baslik || 'İş'), el('p', { class: 'ozellik' }, el('span', {}, is ? 'Makine sahibi: ' : 'İş sahibi: ', el('b', {}, ad || '')), yol(s) && el('span', {}, yol(s)), s.kiralama ? el('span', {}, donem(s)) : s.ilan_miktar && el('span', {}, `${sayi(s.ilan_miktar)} ${BIRIM[s.ilan_birim] || ''}`))), durum(s.durum, true)),
    s.durum !== 'IPTAL' && el('ol', { class: 'adimlar' }, ADIM.map(([, t], i) => el('li', { class: i < n || s.durum === 'TAMAMLANDI' ? 'gecti' : i === n ? 'simdi' : '', 'aria-current': i === n ? 'step' : null }, t))), el('div', { class: 'dugmeler', style: s.durum === 'IPTAL' && 'margin-top:18px' }, E.filter(Boolean)));
}
function puanDugmesi(s, ad) {
  const b = el('button', { class: 'dugme kenarli', type: 'button', hidden: true, onclick: () => {
    const f = el('form', { class: 'form' }, el('fieldset', { class: 'puanla' }, el('legend', { class: 'gizli' }, 'Puan'), [1, 2, 3, 4, 5].map(p => el('label', {}, el('input', { type: 'radio', name: 'puan', value: p, required: true, 'aria-label': `${p} yıldız` }), el('span', { 'aria-hidden': 'true' }, '★')))), el('label', { class: 'alan' }, 'Yorumun (istersen)', el('textarea', { name: 'yorum', maxlength: '500' })), el('button', { class: 'dugme turuncu' }, 'Puanı gönder')), d = pencere(`${ad || 'Karşı taraf'} nasıldı?`, f);
    f.addEventListener('submit', e => { e.preventDefault(); mesgul($('button', f), async () => { await istek('/puanlar', { yontem: 'POST', veri: { siparis_id: s.id, puan: Number(f.puan.value), yorum: f.yorum.value.trim() } }); d.close(); b.hidden = true; tost('Puanın gönderildi.'); }); });
  } }, 'Puan ver'); istek(`/puanlar/siparis/${s.id}/benim`).then(d => { b.hidden = !d.puanlayabilir; }).catch(() => {}); return b;
}

if (girisGerekli()) basla();
