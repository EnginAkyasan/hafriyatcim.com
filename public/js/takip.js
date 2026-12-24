/* Gerçek takip: makine sahibi konumunu paylaşır, iş sahibi haritada izler. */
import { $, el, istek, cerceve, kullanici, jeton, girisGerekli, soket, durum, sayi, tarih, tost, hata } from './cekirdek.js';
cerceve();
const alan = $('#alan'), id = new URLSearchParams(location.search).get('siparis'), ben = kullanici(), ACIK = ['AKTIF', 'YOLA_CIKTI', 'MOLA_VERDI'];
(id ? tek() : liste()).catch(e => alan.replaceChildren(el('p', { class: 'bos' }, e.message + ' ', el('a', { href: 'dashboard.html#isler' }, 'İşlerime dön'))));

async function liste() {
  if (!jeton()) return alan.append(el('section', { class: 'kutu dar' }, el('h2', {}, 'Kendi işini izle'), el('p', {}, 'Takip, iki tarafın da ödemesini yaptığı işlerde açılır. Konumu yalnızca o işin tarafları görür.'), el('div', { class: 'dugmeler', style: 'margin-top:18px' }, el('a', { class: 'dugme turuncu', href: 'giris.html?redirect=/takip.html' }, 'Giriş yap'), el('a', { class: 'dugme kenarli', href: 'ilan.html' }, 'İlan ver'))));
  const l = (await istek('/siparisler/benim?limit=100')).siparisler.filter(s => ACIK.includes(s.durum));
  if (l.length === 1) return location.replace('takip.html?siparis=' + l[0].id);
  alan.append(l.length ? el('section', { class: 'kutu dar' }, el('h2', {}, 'Hangi iş?'), el('div', { class: 'satirlar' }, l.map(s => el('div', { class: 'satir' }, el('div', {}, el('b', {}, s.ilan_baslik), el('p', {}, (s.kiralama ? s.baslangic_konum : s.ilan_yuklenecek) || '')), el('div', { class: 'satir-sag' }, durum(s.durum, true), el('a', { href: 'takip.html?siparis=' + s.id }, 'Haritayı aç')))))) : el('p', { class: 'bos' }, 'Şu an izlenecek işin yok. ', el('a', { href: 'dashboard.html#isler' }, 'İşlerim')));
}

async function tek() {
  if (!girisGerekli()) return;
  const s = await istek('/siparisler/' + encodeURIComponent(id)), surucu = s.surucu_id === ben?.id, ad = surucu ? s.musteri_ad : s.surucu_ad, tel = surucu ? s.musteri_telefon : s.surucu_telefon;
  const gecmis = (await istek(`/siparisler/${s.id}/konum-gecmisi`)).konumlar.map(k => ({ ...k, zaman: k.created_at }));
  $('#bas').textContent = s.ilan?.baslik || 'Canlı takip'; $('#ozet').textContent = [s.baslangic_konum || s.ilan?.konum_dan, s.hedef_konum || (!s.kiralama && s.ilan?.konum_a)].filter(Boolean).join(' - ');
  const kutu = el('div', { class: 'harita', role: 'region', 'aria-label': 'Harita' }), son = el('p', { class: 'son', role: 'status' }), hiz = el('p'), dg = el('div', { class: 'dugmeler' }), dur = el('p', {}, durum(s.durum, true));
  alan.replaceChildren(el('div', { class: 'detay takip' }, kutu, el('aside', { class: 'detay-sag' }, el('section', { class: 'kutu' }, el('h2', {}, surucu ? 'Konumunu paylaş' : ad || 'Makine sahibi'), dur, son, hiz, dg))));
  const h = L.map(kutu, { zoomControl: true }).setView([39.1, 35.2], 6); h.attributionControl.setPrefix(false); L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(h);
  const iz = L.polyline(gecmis.map(k => [k.enlem, k.boylam]), { color: '#ff6a13', weight: 6, opacity: .9 }).addTo(h); let im = null, zaman = null;
  const yaz = () => { son.textContent = zaman ? `Son konum: ${once(zaman)}` : surucu ? 'Henüz konum paylaşmadın.' : 'Makine sahibi konum paylaşınca burada görünecek.'; };
  function koy(k, ekle) { const p = [k.enlem, k.boylam]; if (ekle) iz.addLatLng(p); if (im) im.setLatLng(p); else im = L.marker(p, { icon: L.divIcon({ className: 'isaret', iconSize: [30, 30] }), alt: 'Kamyonun yeri' }).addTo(h); zaman = k.zaman; hiz.textContent = k.hiz > 0 ? `Hız: ${sayi(k.hiz, 0)} km/sa` : ''; yaz(); if (ekle) h.panTo(p); }
  if (gecmis.length) { koy(gecmis.at(-1)); h.fitBounds(iz.getBounds().pad(.2), { maxZoom: 15 }); } yaz(); setInterval(yaz, 3e4);

  const io = await soket(); if (!io) { son.textContent += ' Canlı bağlantı kurulamadı, sayfayı yenileyerek son konumu görebilirsin.'; return; }
  const katil = () => io.emit('siparis_katil', { siparis_id: s.id }); if (io.connected) katil(); io.on('connect', katil);
  io.on('konum_guncellendi', k => { if (k.siparis_id === s.id) koy(k, true); }); io.on('siparis_durum', d => { if (d.siparis_id === s.id) dur.replaceChildren(durum(d.durum, true)); }); io.on('hata', e => hata({ message: e.mesaj }));
  if (surucu && ACIK.includes(s.durum)) paylas(io, s, dg); if (tel) dg.append(el('a', { class: 'dugme koyu', href: 'tel:' + tel }, `Ara: ${tel}`)); dg.append(el('a', { class: 'dugme kenarli', href: 'dashboard.html#isler' }, 'İşlerim'));
}
const once = t => { const d = Math.round((Date.now() - new Date(t)) / 6e4); return d < 1 ? 'az önce' : d < 60 ? `${d} dakika önce` : tarih(t, true); };

function paylas(io, s, dg) {
  let w = null, son = 0, kilit = null; const b = el('button', { class: 'dugme turuncu', type: 'button' }, 'Konumumu paylaş'), not = el('p', { class: 'kucuk' }, 'Konumunu yalnızca bu işin sahibi görür. Sayfa açık kaldığı sürece paylaşılır.');
  const birak = () => { navigator.geolocation.clearWatch(w); w = null; kilit?.release().catch(() => {}); kilit = null; b.textContent = 'Konumumu paylaş'; b.className = 'dugme turuncu'; };
  b.addEventListener('click', () => {
    if (w != null) { birak(); return tost('Konum paylaşımı durdu.'); } if (!navigator.geolocation) return tost('Bu tarayıcı konum paylaşamıyor.', true);
    b.textContent = 'Paylaşımı durdur'; b.className = 'dugme koyu'; navigator.wakeLock?.request('screen').then(k => { kilit = k; }).catch(() => {});
    w = navigator.geolocation.watchPosition(p => { if (Date.now() - son < 8000) return; son = Date.now(); const c = p.coords; io.emit('konum_guncelle', { siparis_id: s.id, enlem: c.latitude, boylam: c.longitude, ...(c.speed != null ? { hiz: c.speed * 3.6 } : {}), ...(c.heading != null && !isNaN(c.heading) ? { yon: c.heading } : {}) }); },
      e => { if (e.code === 3) return; birak(); tost(e.code === 1 ? 'Konum izni kapalı. Tarayıcı ayarlarından bu siteye izin ver.' : 'Konumun alınamadı. GPS açık mı?', true); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  }); dg.prepend(b); dg.after(not);
}
