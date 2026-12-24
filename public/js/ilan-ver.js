import { $, $$, el, istek, cerceve, jeton, kullanici, giriseGit, secenekler, ARAC, YUK, cizim, ilanSatiri, sayi, tost, kesit } from './cekirdek.js';
import { ILLER, ILCELER, MARKALAR } from './listeler.js';
cerceve();
const f = $('#ilan'), uyari = $('#uyari'), sec = l => l.map(x => el('option', { value: x }, x)), TASLAK = 'ilanTaslagi', MAX = 10; let fotolar = [];
$('#araclar').append(...Object.entries(ARAC).map(([k, v]) => el('label', {}, el('input', { type: 'radio', name: 'arac_tipi', value: k, checked: k === 'kepce' }), el('span', { class: cizim(k) ? '' : 'yalin' }, cizim(k) && el('img', { src: cizim(k), alt: '' }), v))));
f.yuk_turu.append(...secenekler(YUK, 'Seçilmedi').flat());
f.il.append(el('option', { value: '' }, 'İl seç'), ...sec(ILLER)); f.ail.append(el('option', { value: '' }, 'İl seç'), ...sec(ILLER));
const ilceDoldur = (i, c) => { const l = ILCELER[i.value] || []; c.replaceChildren(el('option', { value: '' }, 'İlçe'), ...sec(l)); c.disabled = !l.length; };
const markaDoldur = () => { const s = f.marka.value, l = MARKALAR[f.arac_tipi.value] || []; f.marka.replaceChildren(el('option', { value: '' }, 'Fark etmez'), ...sec(l)); if (l.includes(s)) f.marka.value = s; };
const yer = (i, c) => i.value ? i.value + (c.value ? ' / ' + c.value : '') : null, n = v => Number(v) > 0 ? Number(v) : null;
const topla = () => ({ ilan_tipi: f.ilan_tipi.value, arac_tipi: f.arac_tipi.value, marka: f.marka.value || null, operatorlu: f.operatorlu.checked, il: f.il.value || null, ilce: f.ilce.value || null, konum_dan: yer(f.il, f.ilce), konum_a: yer(f.ail, f.ailce), konum: yer(f.il, f.ilce),
  yuk_turu: f.yuk_turu.value || null, miktar: n(f.miktar.value), birim: f.birim.value, baslama_tarihi: f.baslama_tarihi.value || null, bitis_tarihi: f.bitis_tarihi.value || null, baslik: f.baslik.value.trim() || otomatik(), aciklama: f.aciklama.value.trim() || null, fiyat: n(f.fiyat.value), fiyat_birimi: f.fiyat_birimi.value });
function otomatik() { const b = s => s.charAt(0).toLocaleUpperCase('tr') + s.slice(1),  t = f.ilan_tipi.value === 'TALEP', y = f.yuk_turu.value, a = ARAC[f.arac_tipi.value]; return b((f.il.value ? f.il.value + ', ' : '') + (t ? (y && y !== 'diger' ? YUK[y].toLocaleLowerCase('tr') + ' işi için ' : '') + a.toLocaleLowerCase('tr') + ' aranıyor' : 'kiralık ' + a.toLocaleLowerCase('tr'))); }
function yansit() {
  const t = f.ilan_tipi.value === 'TALEP';
  $('#opYazi').textContent = t ? 'Operatörüyle birlikte olsun' : 'Operatörüyle veriyorum'; $('#yerBaslik').textContent = t ? 'Nerede ve ne kadar?' : 'Makine nerede?'; f.marka.options[0].textContent = t ? 'Fark etmez' : 'Marka seç'; $('#l3').textContent = t ? 'Miktar' : 'Kapasite'; $('#fiyatNot').textContent = t ? 'Boş bırakırsan teklifler gelir, sen seçersin.' : 'Boş bırakırsan ilanda “Fiyat sor” yazar.';
  f.bitis_tarihi.min = f.baslama_tarihi.value; const s = ilanSatiri({ ...topla(), id: '', fotograflar: fotolar.map(x => x.veri) }); s.removeAttribute('href'); $('#onizleme').replaceChildren(s);
}

/* Fotoğraflar telefonda küçültülür: 8 MB'lık kare yaklaşık 200 KB'a iner. */
async function kucult(d) { const b = await createImageBitmap(d), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = el('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .82); }
async function fotoEkle(l) {
  const d = [...l].filter(x => x.type.startsWith('image/')), yer = MAX - fotolar.length; if (d.length > yer) tost(`En fazla ${MAX} fotoğraf eklenebilir.`, true);
  for (const x of d.slice(0, yer)) try { fotolar.push({ veri: await kucult(x) }); } catch { tost(`${x.name} açılamadı. JPG, PNG ya da WEBP dene.`, true); } fotoCiz();
}
function fotoCiz() { $('#kucukler').replaceChildren(...fotolar.map((x, i) => el('button', { type: 'button', 'aria-label': `Fotoğraf ${i + 1}: kaldır`, title: 'Kaldır', class: 'sil', onclick: () => { fotolar.splice(i, 1); fotoCiz(); } }, el('img', { src: x.veri, alt: '' })))); yansit(); }
$('#foto').addEventListener('change', async e => { await fotoEkle(e.target.files); e.target.value = ''; });
const birak = $('#birak'); for (const o of ['dragover', 'dragleave', 'drop']) birak.addEventListener(o, e => { e.preventDefault(); birak.classList.toggle('ustunde', o === 'dragover'); if (o === 'drop') fotoEkle(e.dataTransfer.files); });

// ── Taslak ve kazı planı ──
const taslakYaz = () => { try { sessionStorage.setItem(TASLAK, JSON.stringify({ ...Object.fromEntries(new FormData(f)), operatorlu: f.operatorlu.checked })); } catch {} };
function doldur(t) {
  for (const k of ['ilan_tipi', 'arac_tipi', 'il', 'ail']) if (t[k]) f.elements[k].value = t[k]; ilceDoldur(f.il, f.ilce); ilceDoldur(f.ail, f.ailce); markaDoldur();
  for (const k of ['ilce', 'ailce', 'marka', 'yuk_turu', 'miktar', 'birim', 'baslama_tarihi', 'bitis_tarihi', 'baslik', 'aciklama', 'fiyat', 'fiyat_birimi']) if (t[k]) f.elements[k].value = t[k]; if ('operatorlu' in t) f.operatorlu.checked = !!t.operatorlu;
}
const oku = k => { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch { return null; } };
function kaziPlani() {
  const p = oku('kaziPlani'), en = n(p?.en), boy = n(p?.boy), der = n(p?.der), h = n(p?.hacim), s = n(p?.sefer); if (!en || !boy || !der || !h) return null;
  return { ilan_tipi: 'TALEP', arac_tipi: p.arac === 'beko' ? 'beko' : 'kepce', yuk_turu: { kum: 'kum', toprak: 'toprak', kil: 'hafriyat', kaya: 'kaya' }[p.zemin], miktar: h, birim: 'm3', baslik: `${sayi(h)} m³ temel kazısı ve hafriyat nakli`, aciklama: `Kazı ölçüsü: ${sayi(en)} x ${sayi(boy)} m, derinlik ${sayi(der)} m. Yerinde ${sayi(h)} m³${s ? `, yaklaşık ${sayi(s)} kamyon seferi` : ''}.` };
}
const u = new URLSearchParams(location.search), bugun = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
ilceDoldur(f.il, f.ilce); ilceDoldur(f.ail, f.ailce); f.baslama_tarihi.min = bugun; f.baslama_tarihi.value = bugun; if (kullanici()?.rol === 'SURUCU') f.ilan_tipi.value = 'TEKLIF'; if (u.get('tip') === 'TEKLIF' || u.get('tip') === 'TALEP') f.ilan_tipi.value = u.get('tip'); if (ARAC[u.get('arac')]) f.arac_tipi.value = u.get('arac');
const t = oku(TASLAK), plan = u.get('kaynak') === 'kazi' && kaziPlani(); if (t) doldur(t); else if (plan) doldur(plan); else markaDoldur();
$('#girisNot').hidden = !!jeton(); yansit();

f.addEventListener('input', e => { if (e.target === f.il) ilceDoldur(f.il, f.ilce); if (e.target === f.ail) ilceDoldur(f.ail, f.ailce); if (e.target.name === 'arac_tipi') markaDoldur(); uyari.textContent = ''; yansit(); taslakYaz(); });
f.addEventListener('submit', async e => {
  e.preventDefault(); const v = topla(), dur = (m, a) => { uyari.textContent = m; a.focus(); };
  if (!v.il) return dur('İlanın hangi ilde olduğunu seç.', f.il); if (v.bitis_tarihi && v.baslama_tarihi && v.bitis_tarihi < v.baslama_tarihi) return dur('Bitiş tarihi başlangıçtan önce olamaz.', f.bitis_tarihi);
  if (!jeton()) { taslakYaz(); return giriseGit(); }
  if (v.ilan_tipi === 'TEKLIF' && kullanici()?.rol !== 'SURUCU') return dur('Kiralık makine ilanını yalnızca makine sahibi hesapları verebilir.', $('[name=ilan_tipi]:checked'));
  const b = $('#gonder'); b.disabled = true; b.textContent = 'Yayınlanıyor';
  try {
    const yeni = fotolar.filter(x => !x.url); if (yeni.length) { const { urls } = await istek('/ilanlar/foto-upload', { yontem: 'POST', veri: { fotograflar: yeni.map(x => x.veri) } }); yeni.forEach((x, i) => { x.url = urls[i]; }); }
    const { ilan } = await istek('/ilanlar', { yontem: 'POST', veri: { ...v, fotograflar: fotolar.map(x => x.url).filter(Boolean) } });
    sessionStorage.removeItem(TASLAK); sessionStorage.removeItem('kaziPlani');
    $('main').replaceChildren(el('section', { class: 'bant' }, el('div', { class: 'ic' }, el('h1', {}, 'İlanın yayında'), el('p', {}, v.ilan_tipi === 'TALEP' ? 'Teklif geldikçe panelinde görürsün. Beğendiğine işi verirsin.' : 'Talep geldikçe panelinde görürsün. Uygun olanı kabul edersin.'), el('div', { class: 'dugmeler', style: 'margin-top:26px' }, el('a', { class: 'dugme turuncu genis', href: 'ilan-detay.html?id=' + ilan.id }, 'İlanı gör'), el('a', { class: 'dugme cam genis', href: 'dashboard.html' }, 'Panele git'))), kesit())); scrollTo(0, 0);
  } catch (x) { uyari.textContent = x.message; b.disabled = false; b.textContent = 'İlanı yayınla'; }
});
