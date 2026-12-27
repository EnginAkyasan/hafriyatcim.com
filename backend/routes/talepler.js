/**
 * hafriyatcim.com — Kiralama talepleri
 *
 * Kiralık makine ilanlarında (ilan_tipi: TEKLIF) yön terstir: ilan makine sahibinindir, iş sahibi talep gönderir.
 *   BEKLIYOR  → makine sahibi yanıtlar
 *   ONAY      → makine sahibi kabul etti, iş sahibinin platform ücreti bekleniyor
 *   KABUL     → iş sahibi ödedi, sipariş oluştu (buradan sonrası normal iş akışı, bkz. odeme.js)
 *   RED / VAZGECTI
 *
 * Kayıtlar `teklifler` koleksiyonunda `tur: 'KIRALAMA'` ile durur; ödeme ve sipariş kodu böylece ortaktır.
 * surucu_id = makine sahibi, musteri_id = talebi gönderen iş sahibi.
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db/database');
const { authMiddleware } = require('../middleware/auth');
const sms = require('../services/sms');
const { TUR, SURE_BIRIMLERI, bugun, gecerliTarih, bitisTarihi, cakisir } = require('../services/kiralama');
const { iletisimVar, ILETISIM_HATASI } = require('../services/iletisimFiltresi');

const router = express.Router();
const ODEME_BEKLEME_MS = 30 * 60 * 1000; // iyzico ödeme sayfası açıkken talep geri çekilmesin

async function haberVer(req, userId, turu, baslik, icerik) {
  await db.insert('bildirimler', { id: uuidv4(), user_id: userId, turu, baslik, icerik, okundu: false });
  const io = req.app.get('io');
  if (io) io.to(`kullanici_${userId}`).emit('yeni_bildirim', { baslik, tip: turu });
}

function smsGonder(kullanici, mesaj) {
  if (kullanici?.telefon) sms.sendSMS(kullanici.telefon, `${mesaj}\nhafriyatcim.com`).catch(console.error);
}

/** Talebi ve ilanını getirir; `alan` (surucu_id / musteri_id) isteği yapana ait değilse yanıtı yazar, null döner. */
async function talepBul(req, res, alan) {
  const talep = await db.findOne('teklifler', { id: req.params.id, tur: TUR });
  if (!talep || talep[alan] !== req.user.id) {
    res.status(404).json({ hata: 'Talep bulunamadı.' });
    return null;
  }
  return { talep, ilan: await db.findOne('ilanlar', { id: talep.ilan_id }) };
}

/** Ödeme sayfası açıkken karar değişirse iş sahibi geçersiz bir talebe para ödeyebilir. */
async function odemeSuruyor(talepId) {
  const son = await db.find('odeme_bekleyenler', { teklif_id: talepId, durum: { $in: ['BEKLIYOR', 'ISLENIYOR'] } });
  return son.some((o) => Date.now() - new Date(o.created_at).getTime() < ODEME_BEKLEME_MS);
}

/** Aynı makine için bu tarihlerle çakışan, kabul edilmiş ve bitmemiş talep. */
async function cakisanTalep(talep) {
  const digerleri = await db.find('teklifler', {
    ilan_id: talep.ilan_id, tur: TUR, id: { $ne: talep.id }, durum: { $in: ['ONAY', 'KABUL'] },
  });
  for (const d of digerleri.filter((x) => cakisir(x, talep))) {
    const siparis = d.durum === 'KABUL' && await db.findOne('siparisler', { teklif_id: d.id });
    if (!siparis || !['TAMAMLANDI', 'IPTAL'].includes(siparis.durum)) return d;
  }
  return null;
}

const sarmala = (ad, is) => async (req, res) => {
  try {
    await is(req, res);
  } catch (err) {
    console.error(`${ad} hatası:`, err);
    res.status(500).json({ hata: 'Sunucu hatası.' });
  }
};

// GET /api/talepler/benim?ilan_id= — iş sahibinin gönderdiği ya da makine sahibine gelen talepler
router.get('/benim', authMiddleware, sarmala('Talep listesi', async (req, res) => {
  const surucu = req.user.rol === 'SURUCU';
  const query = { tur: TUR, [surucu ? 'surucu_id' : 'musteri_id']: req.user.id };
  if (req.query.ilan_id) query.ilan_id = String(req.query.ilan_id);

  const talepler = await db.find('teklifler', query, { sort: { created_at: -1 } });
  res.json({
    talepler: await Promise.all(talepler.map(async (t) => {
      const [ilan, karsi] = await Promise.all([
        db.findOne('ilanlar', { id: t.ilan_id }),
        db.findOne('users', { id: surucu ? t.musteri_id : t.surucu_id }),
      ]);
      return {
        ...t,
        ilan_baslik: ilan ? ilan.baslik : null,
        karsi_ad: karsi ? karsi.ad : null,
        karsi_rating: karsi ? karsi.rating : null,
      };
    })),
  });
}));

// POST /api/talepler — kiralık makine için talep gönder (yalnızca iş sahibi)
router.post('/', authMiddleware, sarmala('Talep gönderme', async (req, res) => {
  if (req.user.rol !== 'MUSTERI') {
    return res.status(403).json({ hata: 'Makineyi yalnızca iş sahibi hesapları isteyebilir.' });
  }

  const { ilan_id, baslangic_tarihi, sure_birimi, il, ilce, mesaj } = req.body;
  const sure = Number(req.body.sure);
  const metin = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

  if (!gecerliTarih(baslangic_tarihi) || baslangic_tarihi < bugun()) {
    return res.status(400).json({ hata: 'Başlangıç için bugün ya da sonrası bir tarih seç.' });
  }
  if (!Number.isInteger(sure) || sure < 1 || sure > 365 || !SURE_BIRIMLERI.includes(sure_birimi)) {
    return res.status(400).json({ hata: 'Süreyi 1 ile 365 arasında tam sayı olarak yaz.' });
  }
  if (!metin(il, 40)) return res.status(400).json({ hata: 'İşin hangi ilde olduğunu seç.' });
  if (iletisimVar(mesaj, il, ilce)) return res.status(400).json({ kod: 'ILETISIM', hata: ILETISIM_HATASI });

  const ilan = await db.findOne('ilanlar', { id: String(ilan_id || '') });
  if (!ilan || ilan.ilan_tipi !== 'TEKLIF') return res.status(404).json({ hata: 'Kiralık makine ilanı bulunamadı.' });
  if (ilan.durum !== 'AKTIF') return res.status(400).json({ hata: 'Bu ilan artık talep almıyor.' });

  const sahip = await db.findOne('users', { id: ilan.user_id });
  if (!sahip || !sahip.aktif || sahip.rol !== 'SURUCU') {
    return res.status(400).json({ hata: 'Bu ilanın sahibi şu an talep alamıyor.' });
  }

  const acik = await db.findOne('teklifler', {
    ilan_id: ilan.id, tur: TUR, musteri_id: req.user.id, durum: { $in: ['BEKLIYOR', 'ONAY'] },
  });
  if (acik) return res.status(409).json({ hata: 'Bu makine için yanıtlanmamış bir talebin var. Yenisi için önce ondan vazgeç.' });

  const talep = await db.insert('teklifler', {
    id: uuidv4(),
    tur: TUR,
    ilan_id: ilan.id,
    musteri_id: req.user.id,
    surucu_id: ilan.user_id,
    baslangic_tarihi,
    sure,
    sure_birimi,
    bitis_tarihi: bitisTarihi(baslangic_tarihi, sure, sure_birimi),
    is_yeri: [metin(il, 40), metin(ilce, 60)].filter(Boolean).join(' / '),
    // İlan fiyatı aynı birimdeyse tahmini kira; değilse taraflar konuşur
    fiyat: ilan.fiyat && ilan.fiyat_birimi === sure_birimi ? ilan.fiyat * sure : null,
    mesaj: metin(mesaj, 1000),
    durum: 'BEKLIYOR',
  });

  await haberVer(req, ilan.user_id, 'KIRALAMA_TALEBI', 'Makinen isteniyor',
    `${req.user.ad}, "${ilan.baslik}" için talep gönderdi.`);
  smsGonder(sahip, `"${ilan.baslik}" için kiralama talebi geldi. Yanıtlamak için giriş yap.`);

  res.status(201).json({ mesaj: 'Talebin gönderildi.', talep });
}));

// PUT /api/talepler/:id/onay — makine sahibi kabul eder; çakışan tarih varsa { yine_de: true } ister
router.put('/:id/onay', authMiddleware, sarmala('Talep onayı', async (req, res) => {
  const kayit = await talepBul(req, res, 'surucu_id');
  if (!kayit) return;
  const { talep, ilan } = kayit;

  if (talep.baslangic_tarihi < bugun()) {
    return res.status(400).json({ hata: 'Talebin başlangıç tarihi geçmiş. İş sahibi yeni tarihle tekrar istemeli.' });
  }
  if (talep.durum === 'BEKLIYOR' && req.body?.yine_de !== true && await cakisanTalep(talep)) {
    return res.status(409).json({ kod: 'CAKISMA', hata: 'Bu tarihlerde aynı makine için kabul ettiğin başka bir talep var.' });
  }

  // Durum koşulu güncellemenin içinde: iki kez basılırsa ya da iş sahibi aynı anda vazgeçerse tek biri geçer
  const n = await db.update('teklifler', { id: talep.id, durum: 'BEKLIYOR' }, { $set: { durum: 'ONAY' } });
  if (!n) return res.status(400).json({ hata: 'Bu talep artık yanıt beklemiyor.' });

  await haberVer(req, talep.musteri_id, 'TALEP_ONAY', 'Talebin kabul edildi',
    `"${ilan?.baslik || 'Makine'}" için talebin kabul edildi. Platform ücretini ödeyince sıra makine sahibine geçer.`);
  smsGonder(await db.findOne('users', { id: talep.musteri_id }),
    `"${ilan?.baslik || 'Makine'}" için talebin kabul edildi. Devam etmek için giriş yapıp platform ücretini öde.`);
  res.json({ mesaj: 'Talep kabul edildi. İş sahibinin ödemesi bekleniyor.' });
}));

/** Ödeme yapılmadan önce iki taraf da çekilebilir. */
const geriCek = (alan, durum, kime, turu, baslik, icerik, yanit) => sarmala('Talep kapatma', async (req, res) => {
  const kayit = await talepBul(req, res, alan);
  if (!kayit) return;
  if (await odemeSuruyor(kayit.talep.id)) {
    return res.status(409).json({ hata: 'İş sahibi şu an ödeme sayfasında. Yarım saat içinde tamamlanmazsa tekrar dene.' });
  }
  const n = await db.update('teklifler', { id: kayit.talep.id, durum: { $in: ['BEKLIYOR', 'ONAY'] } }, { $set: { durum } });
  if (!n) return res.status(400).json({ hata: 'Bu talep artık değiştirilemez.' });
  await haberVer(req, kayit.talep[kime], turu, baslik, icerik(kayit.ilan?.baslik || 'Makine', req.user.ad));
  res.json({ mesaj: yanit });
});

// PUT /api/talepler/:id/red — makine sahibi reddeder
router.put('/:id/red', authMiddleware, geriCek('surucu_id', 'RED', 'musteri_id', 'TALEP_RED', 'Talebin reddedildi',
  (ilan) => `"${ilan}" için gönderdiğin talep reddedildi.`, 'Talep reddedildi.'));

// PUT /api/talepler/:id/vazgec — iş sahibi vazgeçer
router.put('/:id/vazgec', authMiddleware, geriCek('musteri_id', 'VAZGECTI', 'surucu_id', 'KIRALAMA_TALEBI', 'Talep geri çekildi',
  (ilan, ad) => `${ad}, "${ilan}" için gönderdiği talepten vazgeçti.`, 'Talebinden vazgeçtin.'));

module.exports = router;
