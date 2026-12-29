import { KaziSahnesi, MakineSahnesi, ucBoyutVar } from './saha.js';

const $ = id => document.getElementById(id);
const tr = (n, k = 0) => n.toLocaleString('tr-TR', { maximumFractionDigits: k });
const kisa = innerWidth <= 760;

// ── Toprak kesiti kenarları ──
document.querySelectorAll('.kesit').forEach((s, k) => {
  let d = 'M0 30'; for (let i = 0; i <= 160; i++) { const x = i/160; d += `L${(x*1000).toFixed(1)} ${(15 + 7*Math.sin(x*9+k*2) + 4*Math.sin(x*23+k) + 2.6*Math.sin(x*71+k*5) + 1.4*Math.sin(x*167)).toFixed(1)}`; }
  s.innerHTML = `<path d="${d}L1000 30Z"/>`;
});

// ── Kazı hesabı ──
// kabarma: kazılan malzemenin hacim artışı; hiz: 20 tonluk ekskavatörle saatte yerinde m³
const ZEMIN = { kum: { kab: 1.12, hiz: 80 }, toprak: { kab: 1.25, hiz: 65 }, kil: { kab: 1.35, hiz: 48 }, kaya: { kab: 1.5, hiz: 15 } };
const g = { en: $('en'), boy: $('boy'), der: $('der') };
const sec = ad => document.querySelector(`input[name=${ad}]:checked`).value;
const doldur = r => r.style.setProperty('--d', (r.value - r.min)/(r.max - r.min)*100 + '%');
let plan = {}, saha = null;

function hesapla() {
  const en = +g.en.value, boy = +g.boy.value, der = +g.der.value, zemin = sec('zemin'), z = ZEMIN[zemin], hacim = Math.round(en*boy*der);
  const kabarik = Math.round(hacim*z.kab), sefer = Math.ceil(kabarik / +sec('kasa'));
  const beko = hacim <= 120 && der <= 3.5 && zemin !== 'kaya';
  const saat = hacim / (beko ? z.hiz*.35 : z.hiz), gun = Math.max(.5, Math.ceil(saat/8*2)/2);
  plan = { en, boy, der, zemin, hacim, sefer, arac: beko ? 'beko' : 'kepce' };
  $('vEn').textContent = tr(en, 1) + ' m'; $('vBoy').textContent = tr(boy, 1) + ' m'; $('vDer').textContent = tr(der, 1) + ' m';
  $('oEn').textContent = tr(en, 1) + ' m'; $('oBoy').textContent = tr(boy, 1) + ' m'; $('oDer').textContent = tr(der, 1) + ' m derin';
  $('sHacim').textContent = tr(hacim) + ' m³'; $('sKabarik').textContent = tr(kabarik) + ' m³';
  $('sSefer').textContent = tr(sefer);
  $('sMakine').textContent = beko ? 'Beko loder' : zemin === 'kaya' ? 'Kırıcılı ekskavatör' : 'Ekskavatör, 20 ton';
  $('sGun').textContent = gun === .5 ? 'Yarım iş günü' : tr(gun, 1) + ' iş günü';
  Object.values(g).forEach(doldur);
  saha?.olcu(en, boy, der);
}
$('hesap').addEventListener('input', hesapla);
$('hesap').addEventListener('submit', e => {
  e.preventDefault(); try { sessionStorage.setItem('kaziPlani', JSON.stringify(plan)); } catch {}
  location.href = 'ilan.html?kaynak=kazi';
});

// ── Kazı sahnesi ──
// Sayfa hazır kareyle açılır. Canlı çukur, düğmeye basınca ya da ilk ölçü değişince onun üstünde kurulur.
const yerlestir = (el, [x, y], gor) => { el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; el.style.opacity = gor ? 1 : 0; };
const etiketEl = { en: $('oEn'), boy: $('oBoy'), der: $('oDer') }, kose = $('kose'), canliAc = $('canliAc');
function sahneKur() {
  saha = new KaziSahnesi($('kaziKanvas'), {
    etiket(p, gor) {
      if (!$('sahne').classList.contains('canli')) requestAnimationFrame(() => $('sahne').classList.add('canli'));
      for (const k in etiketEl) yerlestir(etiketEl[k], [p[k][0] - (k === 'en' ? 30 : k === 'der' ? 40 : -10), p[k][1] - (k === 'der' ? 46 : -4)], gor);
      yerlestir(kose, p.kose, gor); kose.style.pointerEvents = gor ? 'auto' : 'none';
    },
  });
  $('kaziKanvas').addEventListener('kapandi', () => { saha = null; $('sahne').classList.remove('canli'); kose.hidden = true; for (const e of Object.values(etiketEl)) e.hidden = true; });
  const duzen = () => { if (!saha) return; saha.kaymaX = innerWidth > 760 ? .34 : -.12; saha.kaymaY = innerWidth > 760 ? -.2 : -.42; saha.kaydir = Math.max(0, scrollY / ($('sahne').offsetHeight*1.15)); saha.iste(); };
  addEventListener('scroll', duzen, { passive: true }); addEventListener('resize', duzen); duzen();
  $('sahne').addEventListener('pointermove', e => { if (saha && e.pointerType === 'mouse' && !saha.tutuluyor) saha.fare = [e.clientX/innerWidth*2-1, e.clientY/innerHeight*2-1]; });
  // köşeden çekerek çizme
  kose.addEventListener('pointerdown', e => { kose.setPointerCapture(e.pointerId); saha.tutuluyor = true; kose.classList.add('kullanildi'); e.preventDefault(); });
  kose.addEventListener('pointermove', e => {
    if (!saha?.tutuluyor) return; const r = $('kaziKanvas').getBoundingClientRect(), [x, z] = saha.zemin(e.clientX - r.left, e.clientY - r.top);
    if (isFinite(x) && isFinite(z)) { g.en.value = Math.abs(x)*2; g.boy.value = Math.abs(z)*2; hesapla(); }
  });
  const birak = () => { if (!saha) return; saha.tutuluyor = false; saha.iste(); };
  kose.addEventListener('pointerup', birak); kose.addEventListener('pointercancel', birak);
}
let denendi = !ucBoyutVar(); canliAc.hidden = denendi; if (denendi) kose.hidden = true;
function sahneAc() {
  if (denendi) return; denendi = true; canliAc.disabled = true; canliAc.textContent = 'Açılıyor…';
  // kurulum ana iş parçacığını kısa süre tutar: önce yazı ekrana gelsin
  requestAnimationFrame(() => setTimeout(() => {
    try { sahneKur(); hesapla(); } catch (e) { console.warn('3B sahne açılamadı:', e.message); saha = null; kose.hidden = true; }
    canliAc.hidden = true;
  }));
}
canliAc.addEventListener('click', () => { sahneAc(); g.en.focus({ preventScroll: true }); });
for (const r of Object.values(g)) r.addEventListener('change', sahneAc);
hesapla();

// ── Makine kataloğu ──
const MAKINE = [
  ['kepce', 'Ekskavatör', 'Temel kazısı, kanal, yükleme. Hafriyatın ana makinesi.', [['Sınıf', '20–22 ton'], ['Kazı derinliği', '6,5 m'], ['Kova', '1 m³']], 'Ekskavatör ilanlarını gör'],
  ['beko', 'Beko loder', 'Dar arsada kazar, yükler, dolguyu düzeltir. Küçük işin tek makinesi.', [['Sınıf', '8–9 ton'], ['Kazı derinliği', '4,3 m'], ['Ön kova', '1 m³']], 'Beko loder ilanlarını gör'],
  ['damperli', 'Damperli kamyon', 'Kazılan toprağı döküm sahasına taşır.', [['Tip', '10 teker'], ['Kasa', '14–16 m³']], 'Damperli kamyon ilanlarını gör'],
  ['greyder', 'Greyder', 'Yol ve platformda ince tesviye yapar.', [['Sınıf', '15–18 ton'], ['Bıçak', '3,7 m']], 'Greyder ilanlarını gör'],
  ['vinc', 'Mobil vinç', 'Demir, kalıp ve makine montajını kaldırır.', [['Sınıf', '50 ton'], ['Ana bom', '40 m']], 'Vinç ilanlarını gör'],
  ['mikser', 'Beton mikseri', 'Çukur bitince temel betonunu getirir.', [['Kazan', '8–12 m³']], 'Mikser ilanlarını gör'],
];
let vitrin = null, durgun = false; const liste = $('makineListe'), resim = $('makineResim');
function makineSec(i, odak) {
  const [ad, , ne, deger, link] = MAKINE[i];
  [...liste.children].forEach((b, j) => { b.setAttribute('aria-selected', j === i); b.tabIndex = j === i ? 0 : -1; });
  if (odak) { liste.children[i].focus({ preventScroll: true }); }
  if (kisa) liste.scrollTo({ left: liste.children[i].offsetLeft - 18, behavior: 'smooth' });
  $('kNe').textContent = ne; $('kLink').textContent = link; $('kLink').href = 'ilanlar.html?arac=' + ad;
  $('kDeger').replaceChildren(...deger.map(([a, b]) => { const d = document.createElement('div'), t = document.createElement('dt'), v = document.createElement('dd'); t.textContent = a; v.textContent = b; d.append(t, v); return d; }));
  vitrin?.sec(ad); if (durgun) { resim.src = `gorsel/${ad}.webp`; resim.alt = MAKINE[i][1]; }
}
liste.innerHTML = MAKINE.map(m => `<button type="button" role="tab" aria-controls="kunye">${m[1]}</button>`).join('');
[...liste.children].forEach((b, i) => b.addEventListener('click', () => makineSec(i)));
liste.addEventListener('keydown', e => { const y = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!y) return; e.preventDefault(); const i = [...liste.children].indexOf(document.activeElement); makineSec((i + y + MAKINE.length) % MAKINE.length, true); });
makineSec(0);
// ikinci sahne, yaklaşınca kurulur
new IntersectionObserver(([e], o) => {
  if (!e.isIntersecting) return; o.disconnect();
  const k = $('makineKanvas'), secili = () => [...liste.children].findIndex(b => b.getAttribute('aria-selected') === 'true');
  // 3B çalışmıyorsa aynı makinenin hazır görseli durur
  const dondur = () => { vitrin = null; durgun = true; k.hidden = true; resim.hidden = false; makineSec(secili()); };
  k.addEventListener('kapandi', dondur);
  try {
    vitrin = new MakineSahnesi(k, { ilk: MAKINE[secili()][0] });
    const d = () => { if (!vitrin) return; vitrin.kaymaX = innerWidth > 760 ? .36 : 0; vitrin.kaymaY = innerWidth > 760 ? -.12 : 0; vitrin.iste(); }; d(); addEventListener('resize', d);
    let x0 = 0, t0 = 0;
    k.addEventListener('pointerdown', e => { vitrin.tut = true; vitrin.hiz = 0; x0 = e.clientX; t0 = e.timeStamp; k.setPointerCapture(e.pointerId); });
    k.addEventListener('pointermove', e => { if (!vitrin?.tut) return; const f = (e.clientX - x0)*.008; vitrin.aci += f; vitrin.hiz = f/Math.max(.008, (e.timeStamp - t0)/1000); x0 = e.clientX; t0 = e.timeStamp; vitrin.iste(); });
    for (const n of ['pointerup', 'pointercancel']) k.addEventListener(n, () => { if (vitrin) vitrin.tut = false; });
  } catch (e) { console.warn('Katalog sahnesi açılamadı:', e.message); dondur(); }
}, { rootMargin: '900px' }).observe($('makineler'));

// ── Numara açılması ── (gösterim amaçlı, gerçek olmayan numara)
const NUMARA = '0555 000 00 00', ACIK = 4;
$('hane').innerHTML = [...NUMARA].map((c, i) => c === ' ' ? '<span class="ara"></span>' : i < ACIK ? `<span>${c}</span>` : `<span style="--s:${i-ACIK}"><i><b class="kapali">0</b>${[7, 3, 9, 1, +c].map(n => `<b>${n}</b>`).join('')}</i></span>`).join('');
function numara() {
  const a = $('aMusteri').checked, b = $('aMakineci').checked, acik = a && b;
  $('hane').querySelectorAll('i').forEach(i => { i.style.transform = acik ? `translateY(${-5/6*100}%)` : ''; });
  $('hane').setAttribute('aria-label', acik ? 'Numara açıldı, örnek: ' + NUMARA : 'Kapalı telefon numarası');
  $('haneDurum').textContent = acik ? 'Numara açıldı. Buradaki numara örnektir.' : a ? 'Makine sahibinin ödemesi bekleniyor. Numara kapalı.' : b ? 'İş sahibinin ödemesi bekleniyor. Numara kapalı.' : 'İkisini de aç, numaraya ne olduğunu gör.';
}
$('aMusteri').addEventListener('change', numara); $('aMakineci').addEventListener('change', numara); numara();

// ── Yatan makine ──
function kayip() {
  const k = +$('kira').value, b = +$('bos').value; $('vKira').textContent = tr(k) + ' ₺'; $('vBos').textContent = b + ' gün'; $('kayip').textContent = tr(k*b) + ' ₺'; doldur($('kira')); doldur($('bos'));
}
$('kira').addEventListener('input', kayip); $('bos').addEventListener('input', kayip); kayip();

document.querySelector('.menu').addEventListener('click', e => { if (e.target.tagName === 'A') e.currentTarget.open = false; });

// ── Canlı veriler ──
const API = ['localhost', '127.0.0.1'].includes(location.hostname) && location.port !== '5050' && !window.ORNEK_ILAN ? `http://${location.hostname}:5050/api` : '/api';
const BIRIM = { saat: 'saat', gun: 'gün', hafta: 'hafta', ay: 'ay', sefer: 'sefer', ton: 'ton', m3: 'm³', adet: 'adet' };
function isleriCiz(l, ornek) {
  const k = $('isListe'); k.removeAttribute('aria-busy');
  if (!l.length) { k.innerHTML = '<p class="bos">Şu an açık iş yok. İlk ilanı sen ver, makine sahipleri görsün.</p>'; return; }
  k.replaceChildren(...l.map(i => {
    const a = document.createElement('a'); a.className = 'is'; a.href = ornek ? 'ilanlar.html' : 'ilan-detay.html?id=' + encodeURIComponent(i.id);
    const ek = (t, s, c) => { const e = document.createElement(t); e.textContent = s; if (c) e.className = c; a.append(e); };
    ek('b', i.baslik || 'Başlıksız ilan'); ek('span', i.konum_dan || i.konum || 'Konum belirtilmedi');
    ek('span', i.miktar ? `${tr(+i.miktar, 1)} ${BIRIM[i.birim] || ''}` : 'Miktar sorulacak');
    ek('span', i.fiyat ? `${tr(+i.fiyat)} ₺ / ${BIRIM[i.fiyat_birimi] || 'iş'}` : 'Teklif bekliyor', 'fiyat'); return a;
  }));
  if (ornek) { const p = document.createElement('p'); p.className = 'ornek'; p.textContent = 'Bu liste tasarımı göstermek için hazırlanmış örnek ilanlardır.'; k.append(p); }
}
if (window.ORNEK_ILAN) isleriCiz(window.ORNEK_ILAN, true);
else {
  fetch(API + '/ilanlar?ilan_tipi=TALEP&limit=6').then(r => r.ok ? r.json() : Promise.reject(r.status)).then(d => isleriCiz(d.ilanlar || []))
    .catch(() => { $('isListe').removeAttribute('aria-busy'); $('isListe').innerHTML = '<p class="bos">İlanlar şu an yüklenemedi. Sayfayı yenile ya da tüm ilanlar sayfasını aç.</p>'; });
  fetch(API + '/odeme/bilgi').then(r => r.ok ? r.json() : null).then(d => { if (d && d.toplam) document.querySelectorAll('.ucret').forEach(e => { e.textContent = tr(+d.toplam, 2) + ' ₺'; }); }).catch(() => {});
}
try { const u = JSON.parse(localStorage.getItem('user') || 'null'); if (u) { $('girisLink').textContent = 'Panelim'; $('girisLink').href = 'dashboard.html'; const m = document.querySelector('[data-panel]'); m.textContent = 'Panelim'; m.href = 'dashboard.html'; } } catch {}
