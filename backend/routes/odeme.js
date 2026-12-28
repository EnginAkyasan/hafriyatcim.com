/**
 * hafriyatcim.com — Ödeme Route'ları
 * 
 * AKIŞ:
 * 1. Müşteri → POST /api/odeme/musteri/:teklifId → iyzico formu açılır
 * 2. 3D Secure tamamlanır → POST /api/odeme/callback → sipariş oluşur, tırcıya SMS
 * 3. Tırcı → POST /api/odeme/surucu/:siparisId → iyzico formu açılır  
 * 4. 3D Secure tamamlanır → POST /api/odeme/callback → iletişim bilgileri paylaşılır
 * Tırcı 48 saatte ödemezse müşterinin ücreti tamamen iade edilir (bkz. services/iade.js)
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db/database');
const { authMiddleware } = require('../middleware/auth');
const { initiate3DPayment, verify3DPayment, simulatePayment, isConfigured, PLATFORM_FEE } = require('../services/iyzico');
const sms = require('../services/sms');
const iade = require('../services/iade');
const { TUR: KIRALAMA, bugun } = require('../services/kiralama');

const router = express.Router();
const KAPANMIS = 'Bu iş ödemeye kapanmış. Ödemenin tamamı kartına iade ediliyor.';
const IADE_SAYFASI = '/odeme-hata.html?kod=IADE';

// ─── GET /api/odeme/bilgi — Ödeme tutarı bilgisi (public) ────────────────────
router.get('/bilgi', (req, res) => {
  res.json({
    net: PLATFORM_FEE.net,
    kdv: PLATFORM_FEE.kdv,
    kdv_orani: PLATFORM_FEE.kdv_orani,
    toplam: PLATFORM_FEE.total,
    bekleme_saati: iade.ODEME_BEKLEME_SAATI,
    aciklama: 'Eşleşme başına her taraftan alınan platform ücreti',
  });
});

// ─── POST /api/odeme/musteri/:teklifId — Müşteri ödeme başlat ────────────────
router.post('/musteri/:teklifId', authMiddleware, async (req, res) => {
  try {
    // Sadece müşteri rolü
    if (req.user.rol !== 'MUSTERI' && req.user.rol !== 'ADMIN') {
      return res.status(403).json({ hata: 'Yalnızca müşteriler bu işlemi yapabilir.' });
    }

    const teklif = await db.findOne('teklifler', { id: req.params.teklifId });
    if (!teklif) return res.status(404).json({ hata: 'Teklif bulunamadı.' });
    // Kiralama talebinde ödeyen, talebi gönderen iş sahibidir ve makine sahibinin önceden kabul etmesi gerekir
    const kiralama = teklif.tur === KIRALAMA;

    const ilan = await db.findOne('ilanlar', { id: teklif.ilan_id });
    if (!ilan) return res.status(404).json({ hata: 'İlan bulunamadı.' });
    if ((kiralama ? teklif.musteri_id : ilan.user_id) !== req.user.id) return res.status(403).json({ hata: 'Bu işlemi yapamazsınız.' });
    if (teklif.durum !== (kiralama ? 'ONAY' : 'BEKLIYOR')) {
      return res.status(400).json({ hata: kiralama ? 'Bu talep ödemeye açık değil.' : 'Bu teklif artık geçerli değil.' });
    }
    if (kiralama && teklif.baslangic_tarihi < bugun()) {
      return res.status(400).json({ hata: 'Talebin başlangıç tarihi geçti. Yeni tarihle tekrar talep gönder.' });
    }

    // Zaten ödeme yapıldı mı?
    const mevcutSiparis = await db.findOne('siparisler', {
      ilan_id: ilan.id,
      teklif_id: teklif.id,
      musteri_odeme_durumu: 'ODENDI',
    });
    if (mevcutSiparis) {
      return res.status(409).json({ hata: 'Bu teklif için ödeme zaten yapılmış.' });
    }

    const conversationId = `M_${req.user.id}_${teklif.id}_${Date.now()}`;
    const callbackUrl = `${process.env.FRONTEND_URL || 'http://localhost:5050'}/api/odeme/callback`;

    // Sandbox modda simüle et
    if (process.env.NODE_ENV !== 'production') {
      const sim = simulatePayment(conversationId);

      // Sipariş oluştur veya güncelle
      if (!await _musteriOdemeBasarili(conversationId, req.user.id, teklif, ilan, sim, req.app.get('io'))) return res.status(409).json({ hata: KAPANMIS });

      return res.json({
        sandbox: true,
        mesaj: 'Ödeme simüle edildi (sandbox modu).',
        conversationId,
        yonlendirme: '/dashboard.html',
      });
    }

    // Production: iyzico hosted checkout
    if (!isConfigured()) {
      return res.status(503).json({ hata: 'Ödeme altyapısı yapılandırılmamış. Lütfen daha sonra tekrar deneyin.' });
    }
    const kullanici = await db.findOne('users', { id: req.user.id });
    const ip = req.ip;

    let result;
    try {
      result = await initiate3DPayment({
        conversationId,
        kullanici: { ...kullanici, id: req.user.id },
        aciklama: `İşi Ver — ${ilan.baslik || 'Hafriyat Taşıma'}`,
        callbackUrl,
        ip,
      });
    } catch (err) {
      console.error('iyzico bağlantı hatası:', err.message);
      return res.status(502).json({ hata: 'Ödeme sağlayıcısına ulaşılamadı. Lütfen tekrar deneyin.' });
    }

    if (result.status !== 'success') {
      return res.status(400).json({ hata: result.errorMessage || 'Ödeme başlatılamadı.' });
    }

    // Geçici ödeme kaydı (callback gelince tamamlanacak)
    await db.insert('odeme_bekleyenler', {
      id: uuidv4(),
      conversation_id: conversationId,
      teklif_id: teklif.id,
      ilan_id: ilan.id,
      kullanici_id: req.user.id,
      tip: 'MUSTERI',
      durum: 'BEKLIYOR',
      created_at: new Date().toISOString(),
    });

    res.json({
      paymentPageUrl: result.paymentPageUrl,
      conversationId,
    });

  } catch (err) {
    console.error('Müşteri ödeme hatası:', err);
    res.status(500).json({ hata: 'Sunucu hatası.' });
  }
});

// ─── POST /api/odeme/surucu/:siparisId — Sürücü ödeme başlat ─────────────────
router.post('/surucu/:siparisId', authMiddleware, async (req, res) => {
  try {
    if (req.user.rol !== 'SURUCU' && req.user.rol !== 'ADMIN') {
      return res.status(403).json({ hata: 'Yalnızca sürücüler bu işlemi yapabilir.' });
    }

    const siparis = await db.findOne('siparisler', { id: req.params.siparisId });
    if (!siparis) return res.status(404).json({ hata: 'Sipariş bulunamadı.' });
    if (siparis.surucu_id !== req.user.id) return res.status(403).json({ hata: 'Bu siparişe erişim yetkiniz yok.' });
    if (siparis.musteri_odeme_durumu !== 'ODENDI') {
      return res.status(400).json({ hata: siparis.durum === 'IPTAL' ? 'Ödeme süresi dolduğu için bu iş kapandı.' : 'Müşteri henüz ödeme yapmadı. Lütfen bekleyin.' });
    }
    if (siparis.surucu_odeme_durumu === 'ODENDI') {
      return res.status(409).json({ hata: 'Bu sipariş için ödemeniz zaten alınmış.' });
    }
    if (iade.suresiDoldu(siparis)) {
      return res.status(400).json({ hata: 'Ödeme süresi dolduğu için bu iş kapandı.' });
    }

    const ilan = await db.findOne('ilanlar', { id: siparis.ilan_id });
    const conversationId = `S_${req.user.id}_${siparis.id}_${Date.now()}`;
    const callbackUrl = `${process.env.FRONTEND_URL || 'http://localhost:5050'}/api/odeme/callback`;

    // Sandbox
    if (process.env.NODE_ENV !== 'production') {
      const sim = simulatePayment(conversationId);
      if (!await _suruciOdemeBasarili(conversationId, req.user.id, siparis, ilan, sim, req.app.get('io'))) return res.status(409).json({ hata: KAPANMIS });

      return res.json({
        sandbox: true,
        mesaj: 'Ödeme simüle edildi (sandbox modu).',
        conversationId,
        yonlendirme: '/dashboard.html',
      });
    }

    if (!isConfigured()) {
      return res.status(503).json({ hata: 'Ödeme altyapısı yapılandırılmamış. Lütfen daha sonra tekrar deneyin.' });
    }
    const kullanici = await db.findOne('users', { id: req.user.id });
    const ip = req.ip;

    let result;
    try {
      result = await initiate3DPayment({
        conversationId,
        kullanici: { ...kullanici, id: req.user.id },
        aciklama: `İşi Al — ${ilan?.baslik || 'Hafriyat Taşıma'}`,
        callbackUrl,
        ip,
      });
    } catch (err) {
      console.error('iyzico bağlantı hatası:', err.message);
      return res.status(502).json({ hata: 'Ödeme sağlayıcısına ulaşılamadı. Lütfen tekrar deneyin.' });
    }

    if (result.status !== 'success') {
      return res.status(400).json({ hata: result.errorMessage || 'Ödeme başlatılamadı.' });
    }

    await db.insert('odeme_bekleyenler', {
      id: uuidv4(),
      conversation_id: conversationId,
      siparis_id: siparis.id,
      kullanici_id: req.user.id,
      tip: 'SURUCU',
      durum: 'BEKLIYOR',
      created_at: new Date().toISOString(),
    });

    res.json({
      paymentPageUrl: result.paymentPageUrl,
      conversationId,
    });

  } catch (err) {
    console.error('Sürücü ödeme hatası:', err);
    res.status(500).json({ hata: 'Sunucu hatası.' });
  }
});

// ─── POST /api/odeme/callback — iyzico 3D Secure Callback ────────────────────
router.post('/callback', async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return res.redirect('/odeme-hata.html?kod=TOKEN_EKSIK');

    // Token doğrula
    const sonuc = await verify3DPayment(token);

    if (!sonuc.basarili) {
      console.error('❌ Ödeme doğrulama başarısız:', sonuc.hata);
      return res.redirect(`/odeme-hata.html?mesaj=${encodeURIComponent(sonuc.hata || 'Ödeme başarısız')}`);
    }

    // Bekleyen ödemeyi bul
    const bekleyen = await db.findOne('odeme_bekleyenler', { conversation_id: sonuc.conversationId });
    if (!bekleyen) {
      console.error('❌ Bekleyen ödeme bulunamadı:', sonuc.conversationId);
      return res.redirect('/odeme-hata.html?kod=KAYIT_BULUNAMADI');
    }
    if (bekleyen.durum === 'TAMAMLANDI') {
      // Callback tekrar geldi; iş akışı zaten çalıştı
      return res.redirect(bekleyen.iade ? IADE_SAYFASI : '/odeme-basarili.html');
    }
    // Önce kaydı kilitle (idempotency), sonra iş akışını çalıştır
    const kilit = await db.update('odeme_bekleyenler',
      { conversation_id: sonuc.conversationId, durum: 'BEKLIYOR' },
      { $set: { durum: 'ISLENIYOR', odeme_id: sonuc.odemeId } });
    if (kilit === 0) {
      return res.redirect('/odeme-basarili.html');
    }

    const io = req.app.get('io');
    let gecerli = true;

    if (bekleyen.tip === 'MUSTERI') {
      const teklif = await db.findOne('teklifler', { id: bekleyen.teklif_id });
      const ilan   = await db.findOne('ilanlar',   { id: bekleyen.ilan_id });
      gecerli = await _musteriOdemeBasarili(sonuc.conversationId, bekleyen.kullanici_id, teklif, ilan, sonuc, io);
    } else if (bekleyen.tip === 'SURUCU') {
      const siparis = await db.findOne('siparisler', { id: bekleyen.siparis_id });
      const ilan    = await db.findOne('ilanlar',    { id: siparis?.ilan_id });
      gecerli = await _suruciOdemeBasarili(sonuc.conversationId, bekleyen.kullanici_id, siparis, ilan, sonuc, io);
    }

    // Bekleyen ödeme kaydını temizle
    await db.update('odeme_bekleyenler', { conversation_id: sonuc.conversationId }, { $set: { durum: 'TAMAMLANDI', iade: !gecerli } });

    res.redirect(gecerli ? '/odeme-basarili.html' : IADE_SAYFASI);

  } catch (err) {
    console.error('❌ Callback hatası:', err);
    res.redirect('/odeme-hata.html?kod=SUNUCU_HATASI');
  }
});

// ─── GET /api/odeme/durum/:siparisId — Sipariş ödeme durumu ─────────────────
router.get('/durum/:siparisId', authMiddleware, async (req, res) => {
  try {
    const siparis = await db.findOne('siparisler', { id: req.params.siparisId });
    if (!siparis) return res.status(404).json({ hata: 'Sipariş bulunamadı.' });

    if (siparis.musteri_id !== req.user.id && siparis.surucu_id !== req.user.id && req.user.rol !== 'ADMIN') {
      return res.status(403).json({ hata: 'Bu siparişe erişim yetkiniz yok.' });
    }

    res.json({
      musteri_odeme: siparis.musteri_odeme_durumu || 'BEKLIYOR',
      surucu_odeme:  siparis.surucu_odeme_durumu  || 'BEKLIYOR',
      iletisim_acik: siparis.iletisim_acildi       || false,
      durum:         siparis.durum,
    });
  } catch (err) {
    console.error('Ödeme durum hatası:', err);
    res.status(500).json({ hata: 'Sunucu hatası.' });
  }
});

// ─── ÖZEL: Müşteri ödeme başarılı iş akışı ───────────────────────────────────
// İş bu arada kapandıysa ödemeyi iade eder ve null döner.
async function _musteriOdemeBasarili(conversationId, musteriId, teklif, ilan, { odemeId, tutar }, io) {
  try {
    const kiralama = teklif?.tur === KIRALAMA;

    // 1. Teklife KABUL ver (ilan sahibi ödedi = işi vermek istiyor). Durum koşulu, çift ödemeden yalnızca birini geçirir
    const kabul = teklif && await db.update('teklifler', { id: teklif.id, durum: kiralama ? 'ONAY' : 'BEKLIYOR' }, { $set: { durum: 'KABUL' } });
    if (!kabul) {
      await iade.gecersizOdemeyiIadeEt({ odemeId, tutar, kullaniciId: musteriId, ilanBaslik: ilan?.baslik }, io);
      return null;
    }

    // Kiralık makine başka tarihlerde yeniden kiralanabilir: diğer talepler ve ilan açık kalır
    if (!kiralama) {
      // 2. Diğer teklifleri reddet
      await db.update('teklifler',
        { ilan_id: teklif.ilan_id, id: { $ne: teklif.id }, durum: 'BEKLIYOR' },
        { $set: { durum: 'RED', red_nedeni: 'BASKASI_SECILDI' } }, { multi: true }
      );

      // 3. İlanı kapat
      await db.update('ilanlar', { id: teklif.ilan_id }, { $set: { durum: 'KAPALI' } });
    }

    // 4. Sipariş oluştur
    const odemeTarihi = new Date().toISOString();
    const { id: siparisId } = await db.insert('siparisler', {
      id: uuidv4(),
      ilan_id: teklif.ilan_id,
      teklif_id: teklif.id,
      musteri_id: musteriId,
      surucu_id: teklif.surucu_id,
      toplam_tutar: PLATFORM_FEE.total,
      ...(kiralama ? {
        kiralama: true,
        baslangic_konum: teklif.is_yeri,
        hedef_konum: null,
        baslangic_tarihi: teklif.baslangic_tarihi,
        bitis_tarihi: teklif.bitis_tarihi,
        sure: teklif.sure,
        sure_birimi: teklif.sure_birimi,
      } : {
        baslangic_konum: ilan?.konum_dan,
        hedef_konum: ilan?.konum_a,
      }),
      durum: 'BEKLIYOR_SURUCU',
      musteri_odeme_durumu: 'ODENDI',
      surucu_odeme_durumu: 'BEKLIYOR',
      musteri_odeme_id: odemeId,
      musteri_odeme_tutari: tutar,
      musteri_odeme_tarihi: odemeTarihi,
      son_odeme_tarihi: iade.sonOdemeTarihi(odemeTarihi, kiralama && teklif.baslangic_tarihi),
      iletisim_acildi: false,
      conversation_id: conversationId,
    });

    // 5. Bildirim oluştur
    const sonOdeme = new Date(iade.sonOdemeTarihi(odemeTarihi, kiralama && teklif.baslangic_tarihi))
      .toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    await db.insert('bildirimler', {
      id: uuidv4(),
      user_id: teklif.surucu_id,
      turu: 'ISI_AL_DAVETI',
      baslik: kiralama ? 'İş sahibi ödedi, sıra sende' : '🎉 Size İş Teklifi Var!',
      icerik: kiralama ? `"${ilan?.baslik || 'Makine'}" için kabul ettiğin talebin ücreti ödendi. İşi al, numaralarınız açılsın. Son ödeme: ${sonOdeme}.` : `"${ilan?.baslik || 'Hafriyat İlanı'}" ilanı için işi almak ister misiniz? Dashboard'dan "İşi Al" butonuna tıklayın. Son ödeme: ${sonOdeme}.`,
      okundu: false,
      ilgili_id: siparisId,
    });

    // 6. SMS gönder (tırcıya)
    const surucu = await db.findOne('users', { id: teklif.surucu_id });
    const musteri = await db.findOne('users', { id: musteriId });

    if (surucu?.telefon) {
      if (kiralama) {
        await sms.sendSMS(surucu.telefon, `"${ilan?.baslik || 'Makine'}" için kabul ettiğin talebin ücreti ödendi. Giriş yapıp işi al, numaralarınız açılsın. Son ödeme: ${sonOdeme}\nhafriyatcim.com`);
      } else {
        await sms.sendIsiAlDavet(surucu.telefon, musteri, ilan?.baslik || 'Hafriyat İlanı', sonOdeme);
      }
    }

    // 7. Socket bildirim
    if (io) {
      io.to(`kullanici_${teklif.surucu_id}`).emit('yeni_bildirim', {
        baslik: kiralama ? 'İş sahibi ödedi, sıra sende' : '🎉 Size İş Teklifi Var!',
        tip: 'ISI_AL_DAVETI',
        siparis_id: siparisId,
      });
    }

    console.log(`✅ Müşteri ödemesi tamamlandı. Sipariş: ${siparisId}`);
    return siparisId;

  } catch (err) {
    console.error('❌ Müşteri ödeme iş akışı hatası:', err);
    throw err;
  }
}

// ─── ÖZEL: Sürücü ödeme başarılı iş akışı ────────────────────────────────────
// İş bu arada kapandıysa ya da zaten ödendiyse ödemeyi iade eder ve false döner.
async function _suruciOdemeBasarili(conversationId, suruciId, siparis, ilan, { odemeId, tutar }, io) {
  try {
    // 1. Siparişi güncelle (koşul: süre dolup kapanmadıysa ve ilk ödemeyse)
    const n = siparis && await db.update('siparisler', { id: siparis.id, musteri_odeme_durumu: 'ODENDI', surucu_odeme_durumu: 'BEKLIYOR' }, {
      $set: {
        surucu_odeme_durumu: 'ODENDI',
        surucu_odeme_id: odemeId,
        surucu_odeme_tutari: tutar,
        surucu_odeme_tarihi: new Date().toISOString(),
        durum: 'AKTIF',
        iletisim_acildi: true,
      }
    });
    if (!n) {
      await iade.gecersizOdemeyiIadeEt({ odemeId, tutar, kullaniciId: suruciId, siparisId: siparis?.id, ilanBaslik: ilan?.baslik }, io);
      return false;
    }

    // 2. Her iki tarafın bilgilerini çek
    const musteri = await db.findOne('users', { id: siparis.musteri_id });
    const surucu  = await db.findOne('users', { id: suruciId });

    // 3. İletişim bilgilerini SMS ile paylaş — Asıl değer burada!
    if (musteri && surucu) {
      await sms.sendIletisimBilgileri(musteri, surucu, ilan?.baslik || 'Hafriyat İlanı');
    }

    // 4. Her iki tarafa bildirim
    const bildirimler = [
      {
        user_id: siparis.musteri_id,
        baslik: '✅ Anlaşma tamam, makine sahibinin numarası açıldı',
        icerik: `${surucu?.ad || 'Makine sahibi'} işinizi kabul etti. Telefon: ${surucu?.telefon || '—'}`,
      },
      {
        user_id: suruciId,
        baslik: '✅ İş Onaylandı! Müşteri Telefonu SMS ile Gönderildi',
        icerik: `"${ilan?.baslik || 'Hafriyat İlanı'}" işini aldınız. Müşteri: ${musteri?.ad || '—'}, Tel: ${musteri?.telefon || '—'}`,
      },
    ];

    for (const b of bildirimler) {
      await db.insert('bildirimler', {
        id: uuidv4(),
        ...b,
        turu: 'ILETISIM_ACILDI',
        okundu: false,
        ilgili_id: siparis.id,
      });
    }

    // 5. Socket bildirim
    if (io) {
      io.to(`kullanici_${siparis.musteri_id}`).emit('yeni_bildirim', { baslik: '✅ Anlaşma Tamam!', tip: 'ILETISIM_ACILDI' });
      io.to(`kullanici_${suruciId}`).emit('yeni_bildirim', { baslik: '✅ İş Onaylandı!', tip: 'ILETISIM_ACILDI' });
    }

    console.log(`✅ Sürücü ödemesi tamamlandı. İletişim açıldı. Sipariş: ${siparis.id}`);
    return true;

  } catch (err) {
    console.error('❌ Sürücü ödeme iş akışı hatası:', err);
    throw err;
  }
}

module.exports = router;
