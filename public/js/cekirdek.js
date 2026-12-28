/* İç sayfaların ortak çekirdeği: DOM kurma, API, oturum, üst/alt bölüm, bildirim, biçimleme.
   Sunucudan gelen her metin düğüm olarak eklenir (innerHTML yok), böylece kaçış unutulamaz. */
export const $ = (s, k = document) => k.querySelector(s);
export const $$ = (s, k = document) => [...k.querySelectorAll(s)];
export function el(ad, o, ...cocuk) {
  const e = document.createElement(ad);
  for (const [k, v] of Object.entries(o || {})) {
    if (v == null || v === false || k === 'value') continue;
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (typeof v === 'boolean') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...cocuk.flat(Infinity).filter(c => c != null && c !== false)); if (o?.value != null) e.value = o.value; return e;
}

// ── API ve oturum ──
export const KOK = ['localhost', '127.0.0.1'].includes(location.hostname) && location.port !== '5050' ? `http://${location.hostname}:5050` : '';
const API = KOK + '/api', depo = localStorage;
export const kullanici = () => { try { return JSON.parse(depo.getItem('user') || 'null'); } catch { return null; } };
export const jeton = () => depo.getItem('accessToken');
export function oturumAc(d) { depo.setItem('accessToken', d.accessToken); depo.setItem('refreshToken', d.refreshToken); if (d.kullanici) kullaniciYaz(d.kullanici); }
export const kullaniciYaz = k => { const { id, ad, email, telefon, rol, rating, rating_count } = k; depo.setItem('user', JSON.stringify({ id, ad, email, telefon, rol, rating, rating_count })); };
const temizle = () => ['accessToken', 'refreshToken', 'user'].forEach(k => depo.removeItem(k));
export const giriseGit = () => location.replace('giris.html?redirect=' + encodeURIComponent(location.pathname + location.search + location.hash));
export function girisGerekli() { if (jeton() || depo.getItem('refreshToken')) return true; giriseGit(); return false; }
export async function cikis() { const r = depo.getItem('refreshToken'); if (r) await fetch(API + '/auth/cikis', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: r }) }).catch(() => {}); temizle(); location.href = '/'; }

let yenileme = null;
function jetonYenile() {
  const eski = depo.getItem('refreshToken'); if (!eski) return Promise.resolve(false);
  return yenileme ||= fetch(API + '/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: eski }) })
    .then(async y => { if (y.ok) { oturumAc(await y.json()); return true; } return depo.getItem('refreshToken') !== eski; }) // başka sekme yenilemiş olabilir
    .catch(() => false).finally(() => { yenileme = null; });
}
/* JSON döner; hata durumunda kullanıcıya gösterilebilir mesajlı Error fırlatır (hata.kod = HTTP durumu). */
export async function istek(yol, { yontem = 'GET', veri, tekrar = true } = {}) {
  const b = { ...(veri ? { 'Content-Type': 'application/json' } : {}), ...(jeton() ? { Authorization: 'Bearer ' + jeton() } : {}) };
  let y; try { y = await fetch(API + yol, { method: yontem, headers: b, body: veri ? JSON.stringify(veri) : undefined }); } catch { throw Object.assign(new Error('Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.'), { kod: 0 }); }
  if (y.status === 401 && tekrar && !yol.startsWith('/auth/giris') && depo.getItem('refreshToken')) {
    if (await jetonYenile()) return istek(yol, { yontem, veri, tekrar: false });
    temizle(); giriseGit(); return new Promise(() => {});
  }
  const d = await y.json().catch(() => ({}));
  if (!y.ok) throw Object.assign(new Error(d.hata || 'İşlem tamamlanamadı. Biraz sonra tekrar dene.'), { kod: y.status, veri: d }); return d;
}
let soketSozu = null;
/* Canlı bağlantı; kurulamazsa sayfa canlı güncelleme olmadan çalışmayı sürdürür. */
export function soket() {
  return soketSozu ||= new Promise(tamam => {
    const s = el('script', { src: KOK + '/socket.io/socket.io.js' }); s.onerror = () => tamam(null);
    s.onload = () => { const io = window.io(KOK || location.origin, { auth: cb => cb({ token: jeton() }) }); let denendi = false; io.on('connect', () => { denendi = false; }); io.on('connect_error', async () => { if (denendi) return; denendi = true; await istek('/auth/me').catch(() => {}); io.connect(); }); tamam(io); };
    document.head.append(s);
  });
}

// ── Sözlük ──
export const ARAC = { kepce: 'Ekskavatör', beko: 'Beko loder', damperli: 'Damperli kamyon', kamyon: 'Kamyon', tir: 'TIR / çekici', greyder: 'Greyder', vinc: 'Vinç', mikser: 'Beton mikseri', forklift: 'Forklift', diger: 'Diğer' };
export const YUK = { toprak: 'Toprak', kum: 'Kum', cakil: 'Çakıl', moloz: 'Moloz', hafriyat: 'Hafriyat', beton: 'Hazır beton', asfalt: 'Asfalt', kaya: 'Kaya, taş', diger: 'Diğer' };
export const BIRIM = { saat: 'saat', gun: 'gün', hafta: 'hafta', ay: 'ay', sefer: 'sefer', ton: 'ton', m3: 'm³', adet: 'adet' };
export const DURUM = {
  AKTIF: ['Yayında', 'iyi'], KAPALI: ['Kapandı', ''], IPTAL: ['İptal', 'kotu'], BEKLIYOR: ['Yanıt bekliyor', 'bekle'], KABUL: ['Kabul edildi', 'iyi'], RED: ['Reddedildi', 'kotu'], ONAY: ['Kabul edildi, ödemen bekleniyor', 'bekle'], ONAY_GELEN: ['İş sahibinin ödemesi bekleniyor', 'bekle'], VAZGECTI: ['Vazgeçildi', ''], SURESI_DOLDU: ['Ödeme süresi doldu', ''], ISLENIYOR: ['İşleniyor', 'bekle'], ELLE: ['Elle bakılmalı', 'kotu'],
  BEKLIYOR_SURUCU: ['Makine sahibinin ödemesi bekleniyor', 'bekle'], YOLA_CIKTI: ['Yola çıktı', 'iyi'], MOLA_VERDI: ['Molada', 'bekle'], TESLIM_EDILDI: ['Bitti, onay bekliyor', 'bekle'], TAMAMLANDI: ['Tamamlandı', 'iyi'], BASARILI: ['Başarılı', 'iyi'],
};
export const durum = (k, is) => { const [a, s] = is && k === 'AKTIF' ? ['Numaralar açık', 'iyi'] : DURUM[k] || [k || 'Bilinmiyor', '']; return el('span', { class: 'durum ' + s }, a); };
export const ROL = { MUSTERI: 'İş sahibi', SURUCU: 'Makine sahibi', FIRMA: 'Makine sahibi', ADMIN: 'Yönetici' };
export const sayi = (n, k = 1) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: k });
export const para = n => Number(n).toLocaleString('tr-TR', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' ₺';
export const tarih = (d, saat) => { const t = new Date(d); return isNaN(t) ? '' : t.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: t.getFullYear() === new Date().getFullYear() ? undefined : 'numeric', ...(saat ? { hour: '2-digit', minute: '2-digit' } : {}) }); };
export const sade = s => String(s || '').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').replace(/\s{2,}/g, ' ').trim();
export const yildiz = (p, n) => Number(p) > 0 ? el('span', { class: 'yildiz' }, sayi(p) + (n ? ` (${n})` : '')) : el('span', {}, 'Henüz puanı yok');
export const secenekler = (s, ilk) => [ilk != null && el('option', { value: '' }, ilk), Object.entries(s).map(([k, v]) => el('option', { value: k }, v))];

// ── İlan ──
const CIZIM = { kepce: 'kepce', beko: 'beko', damperli: 'damperli', kamyon: 'damperli', greyder: 'greyder', vinc: 'vinc', mikser: 'mikser' };
export const cizim = arac => CIZIM[arac] ? `gorsel/${CIZIM[arac]}.webp` : null;
export const fotoYolu = f => typeof f !== 'string' ? null : /^\/uploads\//.test(f) ? KOK + f : /^(data:image\/(png|jpe?g|webp|gif);|https:\/\/)/i.test(f) ? f : null;
export function ilanResmi(i) {
  const f = (i.fotograflar || []).map(fotoYolu).find(Boolean), s = f || cizim(i.arac_tipi);
  return s ? el('div', { class: 'resim' }, el('img', { src: s, alt: f ? 'İlan fotoğrafı' : '', loading: 'lazy', decoding: 'async' })) : el('div', { class: 'resim yazili' }, ARAC[i.arac_tipi] || 'Diğer');
}
export const ilanTutari = i => i.fiyat ? el('span', { class: 'tutar' }, para(i.fiyat), ' ', el('small', {}, '/ ' + (BIRIM[i.fiyat_birimi] || 'iş'))) : el('span', { class: 'tutar' }, i.durum && i.durum !== 'AKTIF' ? 'İlan kapandı' : i.ilan_tipi === 'TEKLIF' ? 'Fiyat sor' : 'Teklif bekliyor');
export const ilanOzellik = i => el('p', { class: 'ozellik' }, el('span', {}, i.konum_dan || i.konum || 'Konum belirtilmedi'), el('span', {}, ARAC[i.arac_tipi] || 'Diğer'), i.miktar ? el('span', {}, el('b', {}, `${sayi(i.miktar)} ${BIRIM[i.birim] || ''}`)) : null, i.baslama_tarihi ? el('span', {}, tarih(i.baslama_tarihi)) : null);
export const gelenSayisi = i => { const s = i.ilan_tipi === 'TEKLIF' ? 'talep' : 'teklif'; return i.teklif_sayisi ? `${i.teklif_sayisi} ${s}` : `Henüz ${s} yok`; };
export const ilanSatiri = i => el('a', { class: 'ilan', href: 'ilan-detay.html?id=' + encodeURIComponent(i.id) }, ilanResmi(i),
  el('div', { class: 'orta' }, el('h3', {}, i.baslik || 'Başlıksız ilan'), ilanOzellik(i)),
  el('div', { class: 'sag' }, ilanTutari(i), el('span', {}, gelenSayisi(i))));

// ── Bildirim ve pencere ──
export function tost(m, kotu) { let k = $('.tostlar'); if (!k) document.body.append(k = el('div', { class: 'tostlar', role: 'status' })); const t = el('div', { class: 'tost' + (kotu ? ' kotu' : '') }, sade(m)); k.append(t); setTimeout(() => t.remove(), kotu ? 6000 : 4200); }
export const hata = e => tost(e.message || 'Bir sorun çıktı.', true);
export function pencere(baslik, ...icerik) { const d = el('dialog', {}, el('h2', {}, baslik), ...icerik); d.addEventListener('close', () => d.remove()); d.addEventListener('click', e => { if (e.target === d) d.close(); }); document.body.append(d); d.showModal(); return d; }
export const sor = (baslik, metin, evet, hayir = 'Vazgeç') => new Promise(ok => { let c = false; const d = pencere(baslik, el('p', {}, metin), el('div', { class: 'dugmeler' }, el('button', { class: 'dugme turuncu', type: 'button', onclick: () => { c = true; d.close(); } }, evet), el('button', { class: 'dugme kenarli', type: 'button', onclick: () => d.close() }, hayir))); d.addEventListener('close', () => ok(c)); });
/* Düğmeyi iş bitene kadar kilitler, hatayı gösterir. */
export async function mesgul(b, is) { b.disabled = true; try { return await is(); } catch (e) { hata(e); } finally { b.disabled = false; } }

// ── Üst ve alt ──
export function kesit(sinif = 'kesit', k = 1) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('class', sinif); s.setAttribute('viewBox', '0 0 1000 30'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('aria-hidden', 'true');
  let d = 'M0 30'; for (let i = 0; i <= 160; i++) { const x = i/160; d += `L${(x*1000).toFixed(1)} ${(15 + 7*Math.sin(x*9+k*2) + 4*Math.sin(x*23+k) + 2.6*Math.sin(x*71+k*5) + 1.4*Math.sin(x*167)).toFixed(1)}`; } p.setAttribute('d', d + 'L1000 30Z'); s.append(p); return s;
}
export function cerceve({ alt = true } = {}) {
  const u = jeton() && kullanici(), g = (h, t) => el('a', { href: h }, t), L = [['ilanlar.html', 'İlanlar'], ['/#makineler', 'Makineler'], ['/#nasil', 'Nasıl işliyor'], ['iletisim.html', 'İletişim']];
  document.body.prepend(el('header', { class: 'ust' }, el('a', { class: 'marka', href: '/' }, 'hafriyatcim', el('b', {}, '.com')), el('nav', { 'aria-label': 'Ana menü' }, L.map(l => g(...l))),
    el('div', { class: 'ust-sag' }, el('a', { class: 'giris', href: u ? 'dashboard.html' : 'giris.html' }, u ? 'Panelim' : 'Giriş yap'), el('a', { class: 'dugme turuncu', href: 'ilan.html' }, 'İlan ver'),
      el('details', { class: 'menu' }, el('summary', { 'aria-label': 'Menü' }, el('i')), el('div', {}, L.map(l => g(...l)), g(u ? 'dashboard.html' : 'giris.html', u ? 'Panelim' : 'Giriş yap'), u && g('profil.html', 'Profilim'))))));
  $$('.bant').forEach(b => b.append(kesit()));
  if (!alt) return; const s = (b, ...l) => el('div', {}, el('h3', {}, b), l.map(x => g(...x))), r = (a, t, h) => el('img', { src: a, alt: t, height: String(h) });
  document.body.append(el('footer', { class: 'alt' }, kesit('kesit', 2), el('div', { class: 'ic' }, el('div', { class: 'alt-linkler' },
    s('Platform', ['ilanlar.html', 'İlanlar'], ['ilan.html', 'İlan ver'], ['takip.html', 'Canlı takip']), s('Şirket', ['hakkimizda.html', 'Hakkımızda'], ['iletisim.html', 'İletişim']),
    s('Sözleşmeler', ['kullanici-sozlesmesi.html', 'Kullanıcı sözleşmesi'], ['iptal-iade.html', 'İptal ve iade']), s('Kişisel veriler', ['kvkk.html', 'KVKK'], ['gizlilik.html', 'Gizlilik'], ['cerez.html', 'Çerezler'], ['acik-riza.html', 'Açık rıza']),
    el('div', { class: 'odeme' }, r('logo_ban_colored.svg', 'iyzico ile öde', 26), r('visa.svg', 'Visa', 22), r('mastercard.svg', 'Mastercard', 22))), el('p', { class: 'hak' }, `© ${new Date().getFullYear()} hafriyatcim.com`))));
}
