/**
 * hafriyatcim.com — Platform ücreti iadeleri
 *
 * Kural: iş sahibi önce öder. Makine sahibi süresinde ödemezse iş kapanır ve iş sahibinin
 * ücretinin tamamı iade edilir. Kapanmış bir işe geç gelen ya da ikinci kez alınan ödeme de iade edilir.
 *
 * `iadeler` kaydının anahtarı ödeme numarasıdır: bir ödeme için ikinci iade kaydı açılamaz.
 *   BEKLIYOR → ISLENIYOR → TAMAMLANDI; denemeler tükenirse ELLE (yönetici bakar)
 * Sunucu yarıda kapanırsa tur() kalan işi bulup sürdürür.
 */

const { v4: uuidv4 } = require('uuid');
const db = require('../db/database');
const sms = require('./sms');
const { refundPayment, PLATFORM_FEE } = require('./iyzico');

const DAKIKA = 60 * 1000;
const ODEME_BEKLEME_SAATI = 48;          // değişirse iptal-iade.html ve sözleşme metni de değişmeli
const ODEME_SAYFASI_MS = 30 * DAKIKA;    // açık iyzico sayfasının ömrü; bu sırada iş kapatılmaz
const TUR_ARALIGI = 5 * DAKIKA;
const TAKILMA = 10 * DAKIKA;
const DENEME_ARALIKLARI = [5, 30, 120, 720, 1440].map((d) => d * DAKIKA);

const tl = (n) => `${Number(n).toLocaleString('tr-TR')} ₺`;
const simdi = () => new Date().toISOString();

/** Makine sahibinin ödeyebileceği son an: 48 saat, kiralamada en geç başlangıç gününün sonu. */
function sonOdemeTarihi(odemeTarihi, baslangicTarihi) {
  const son = new Date(odemeTarihi).getTime() + ODEME_BEKLEME_SAATI * 60 * DAKIKA;
  const gunSonu = baslangicTarihi ? new Date(`${baslangicTarihi}T23:59:59+03:00`).getTime() : Infinity;
  return new Date(Math.min(son, gunSonu)).toISOString();
}

const suresiDoldu = (s) => Boolean(s.son_odeme_tarihi) && s.son_odeme_tarihi <= simdi();

async function haberVer(io, userId, turu, baslik, icerik, ilgiliId) {
  await db.insert('bildirimler', { id: uuidv4(), user_id: userId, turu, baslik, icerik, okundu: false, ilgili_id: ilgiliId });
  if (io) io.to(`kullanici_${userId}`).emit('yeni_bildirim', { baslik, tip: turu });
}

/** Aynı ödeme için ikinci çağrı yeni kayıt açmaz, false döner. */
async function iadeKaydiAc({ odemeId, tutar, odemeTarihi, kullaniciId, siparisId = null, sebep }) {
  if (!odemeId) throw new Error(`İade için ödeme numarası yok (sipariş ${siparisId})`);
  const id = `iade_${odemeId}`;
  try {
    await db.insert('iadeler', {
      _id: id, id, odeme_id: odemeId, tutar: Number(tutar) || PLATFORM_FEE.total, odeme_tarihi: odemeTarihi || simdi(),
      kullanici_id: kullaniciId, siparis_id: siparisId, sebep, durum: 'BEKLIYOR', deneme: 0, siradaki: simdi(),
    });
    return true;
  } catch (err) {
    if (err.errorType === 'uniqueViolated') return false;
    throw err;
  }
}

/** Kapanmış ya da zaten ödenmiş bir işe gelen ödeme: tamamı geri gider. */
async function gecersizOdemeyiIadeEt({ odemeId, tutar, kullaniciId, siparisId, ilanBaslik }, io) {
  const yeni = await iadeKaydiAc({ odemeId, tutar, kullaniciId, siparisId, sebep: 'GECERSIZ_ODEME' });
  if (yeni) {
    await haberVer(io, kullaniciId, 'IADE', 'Ödemen iade ediliyor',
      `"${ilanBaslik || 'İş'}" ödemeye kapanmıştı. ${tl(tutar || PLATFORM_FEE.total)} ödemenin tamamı kartına iade ediliyor.`, siparisId);
  }
  tur(io);
}

/** Ödenmemiş işi kapatır. Adımların tekrarı zararsızdır; iade kaydı en son açılır, yarıda kalan iş ondan anlaşılır. */
async function isiKapat(s, io) {
  const ilan = await db.findOne('ilanlar', { id: s.ilan_id });
  const baslik = ilan?.baslik || 'İş';
  await db.update('teklifler', { id: s.teklif_id, durum: 'KABUL' }, { $set: { durum: 'SURESI_DOLDU' } });

  // İş ilanı yeniden yayına girer, bu seçim yüzünden reddedilen teklifler geri gelir (kiralık ilan zaten yayındaydı)
  const yayinda = !s.kiralama && ilan?.durum === 'KAPALI';
  if (yayinda) {
    await db.update('teklifler', { ilan_id: s.ilan_id, durum: 'RED', red_nedeni: 'BASKASI_SECILDI' },
      { $set: { durum: 'BEKLIYOR' }, $unset: { red_nedeni: true } }, { multi: true });
    await db.update('ilanlar', { id: s.ilan_id, durum: 'KAPALI' }, { $set: { durum: 'AKTIF' } });
  }

  const tutar = s.musteri_odeme_tutari || s.toplam_tutar || PLATFORM_FEE.total;
  const yeni = await iadeKaydiAc({
    odemeId: s.musteri_odeme_id, tutar, odemeTarihi: s.musteri_odeme_tarihi, kullaniciId: s.musteri_id, siparisId: s.id, sebep: 'SURE_DOLDU',
  });
  if (!yeni) return;

  const sonuc = yayinda ? ' İlanın yeniden yayında.' : '';
  await haberVer(io, s.musteri_id, 'IADE', 'Ücretin iade ediliyor',
    `Makine sahibi "${baslik}" için süresinde ödemedi. ${tl(tutar)} ücretinin tamamı kartına iade ediliyor.${sonuc}`, s.id);
  await haberVer(io, s.surucu_id, 'IS_KAPANDI', 'Ödeme süresi doldu',
    `"${baslik}" için ücretini süresinde ödemediğin için iş kapandı.`, s.id);
  const musteri = await db.findOne('users', { id: s.musteri_id });
  if (musteri?.telefon) {
    sms.sendSMS(musteri.telefon, `Makine sahibi "${baslik}" için süresinde ödemedi. ${tl(tutar)} ücretinin tamamı kartına iade ediliyor.${sonuc}\nhafriyatcim.com`)
      .catch((e) => console.error('SMS hatası (iade):', e.message));
  }
}

async function odemeSayfasiAcik(siparisId) {
  const l = await db.find('odeme_bekleyenler', { siparis_id: siparisId, tip: 'SURUCU', durum: { $in: ['BEKLIYOR', 'ISLENIYOR'] } });
  return l.some((o) => Date.now() - new Date(o.created_at).getTime() < ODEME_SAYFASI_MS);
}

async function suresiDolanlariKapat(io) {
  const l = await db.find('siparisler', { musteri_odeme_durumu: 'ODENDI', surucu_odeme_durumu: 'BEKLIYOR', durum: { $nin: ['IPTAL', 'TAMAMLANDI'] } });
  for (const s of l.filter(suresiDoldu)) {
    try {
      if (await odemeSayfasiAcik(s.id)) continue;
      // Koşul güncellemenin içinde: makine sahibi tam bu anda öderse ikisinden yalnızca biri geçer
      const n = await db.update('siparisler', { id: s.id, surucu_odeme_durumu: 'BEKLIYOR', musteri_odeme_durumu: 'ODENDI' },
        { $set: { durum: 'IPTAL', iptal_nedeni: 'SURUCU_ODEMEDI', iptal_tarihi: simdi(), musteri_odeme_durumu: 'IADE_BEKLIYOR' } });
      if (n) await isiKapat(s, io);
    } catch (err) {
      console.error(`❌ Süresi dolan iş kapatılamadı (${s.id}):`, err.message);
    }
  }
}

/** Sunucu iş kapanırken ya da iade biterken durduysa kalan adımları tamamlar. */
async function yarimKalanlariTamamla(io) {
  for (const s of await db.find('siparisler', { musteri_odeme_durumu: 'IADE_BEKLIYOR' })) {
    try {
      const kayit = await db.findOne('iadeler', { _id: `iade_${s.musteri_odeme_id}` });
      if (!kayit) await isiKapat(s, io);
      else if (kayit.durum === 'TAMAMLANDI') await db.update('siparisler', { id: s.id }, { $set: { musteri_odeme_durumu: 'IADE_EDILDI' } });
    } catch (err) {
      console.error(`❌ Yarım kalan iade tamamlanamadı (${s.id}):`, err.message);
    }
  }
}

async function tamamla(i, yontem, io) {
  const n = await db.update('iadeler', { _id: i._id, durum: { $ne: 'TAMAMLANDI' } }, { $set: { durum: 'TAMAMLANDI', iade_tarihi: simdi(), yontem, hata: null } });
  if (!n) return;
  if (i.sebep === 'SURE_DOLDU') await db.update('siparisler', { id: i.siparis_id }, { $set: { musteri_odeme_durumu: 'IADE_EDILDI' } });
  await haberVer(io, i.kullanici_id, 'IADE', 'İaden bankana gönderildi',
    `${tl(i.tutar)} iade edildi. Kartına yansıması bankana göre 5-10 iş günü sürebilir.`, i.siparis_id);
}

async function iadeyiIsle(i, io) {
  const n = await db.update('iadeler', { _id: i._id, durum: 'BEKLIYOR' }, { $set: { durum: 'ISLENIYOR', islem_basi: simdi() }, $inc: { deneme: 1 } });
  if (!n) return;
  const deneme = i.deneme + 1;
  const sonuc = await refundPayment({ odemeId: i.odeme_id, tutar: i.tutar, odemeTarihi: i.odeme_tarihi, conversationId: i.id });

  if (sonuc.basarili) {
    await tamamla(i, sonuc.yontem, io);
    return;
  }

  // Yanıt gelmeyen deneme aslında başarılı olmuş olabilir. Tekrar etmek güvenli: iyzico, ödenen tutardan fazlasını iade etmez.
  const bekle = DENEME_ARALIKLARI[deneme - 1];
  await db.update('iadeler', { _id: i._id }, {
    $set: { durum: bekle ? 'BEKLIYOR' : 'ELLE', hata: sonuc.hata, siradaki: new Date(Date.now() + (bekle || 0)).toISOString() },
  });
  console.error(`❌ İade başarısız (${i.id}, deneme ${deneme}): ${sonuc.hata}`);
  if (!bekle) {
    for (const y of await db.find('users', { rol: 'ADMIN' })) {
      await haberVer(io, y.id, 'IADE_ELLE', 'İade elle bakılmalı', `${tl(i.tutar)} iade tamamlanamadı (ödeme ${i.odeme_id}): ${sonuc.hata}. iyzico panelinden kontrol et.`, i.siparis_id);
    }
  }
}

async function iadeleriIsle(io) {
  await db.update('iadeler', { durum: 'ISLENIYOR', islem_basi: { $lt: new Date(Date.now() - TAKILMA).toISOString() } }, { $set: { durum: 'BEKLIYOR' } }, { multi: true });
  for (const i of await db.find('iadeler', { durum: 'BEKLIYOR', siradaki: { $lte: simdi() } })) {
    try {
      await iadeyiIsle(i, io);
    } catch (err) {
      console.error(`❌ İade işlenemedi (${i.id}):`, err.message);
    }
  }
}

let calisiyor = false;
let yeniden = false;
/** Bütün iade işlerini sırayla yürütür; aynı anda tek tur çalışır. Hata fırlatmaz. */
async function tur(io) {
  if (calisiyor) { yeniden = true; return; }
  calisiyor = true;
  try {
    do {
      yeniden = false;
      await suresiDolanlariKapat(io);
      await yarimKalanlariTamamla(io);
      await iadeleriIsle(io);
    } while (yeniden);
  } catch (err) {
    console.error('❌ İade turu hatası:', err);
  } finally {
    calisiyor = false;
  }
}

/** Bu kuraldan önce açılmış işlere de süre tanır; geçmişe dönük kapatmaz. */
async function eskiIslereSureVer() {
  await db.update('siparisler', { musteri_odeme_durumu: 'ODENDI', surucu_odeme_durumu: 'BEKLIYOR', son_odeme_tarihi: { $exists: false } },
    { $set: { son_odeme_tarihi: sonOdemeTarihi(simdi()) } }, { multi: true });
}

async function baslat(io) {
  await eskiIslereSureVer().catch((err) => console.error('❌ Eski işlere süre verilemedi:', err.message));
  tur(io);
  setInterval(() => tur(io), TUR_ARALIGI).unref();
}

module.exports = { ODEME_BEKLEME_SAATI, sonOdemeTarihi, suresiDoldu, gecersizOdemeyiIadeEt, tamamla, tur, baslat };
