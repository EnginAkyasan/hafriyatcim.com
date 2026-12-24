import { $, el, istek, cerceve, ilanSatiri, secenekler, ARAC, YUK } from './cekirdek.js';
import { ILLER, ILCELER, MARKALAR } from './listeler.js';
cerceve();
const f = $('#suzgec'), liste = $('#liste'), adet = $('#adet'), daha = $('#dahaFazla'), sec = l => l.map(x => el('option', { value: x }, x));
$('#arac').append(...secenekler(ARAC, 'Tümü').filter(Boolean).flat()); $('#yuk').append(...secenekler(YUK, 'Tümü').flat());
$('#il').append(el('option', { value: '' }, 'Tüm Türkiye'), ...sec(ILLER));
const ilceler = () => { const l = ILCELER[f.il.value] || []; f.ilce.replaceChildren(el('option', { value: '' }, 'Tümü'), ...sec(l)); f.ilce.disabled = !l.length; };
const markalar = () => { const s = f.marka.value, l = MARKALAR[f.arac_tipi.value] || [...new Set(Object.values(MARKALAR).flat())].filter(m => m !== 'Diğer').sort((a, b) => a.localeCompare(b, 'tr')); f.marka.replaceChildren(el('option', { value: '' }, 'Tümü'), ...sec(l)); if (l.includes(s)) f.marka.value = s; };

const u = new URLSearchParams(location.search); if (u.get('arac')) u.set('arac_tipi', u.get('arac'));
f.arac_tipi.value = u.get('arac_tipi') || ''; f.il.value = u.get('il') || ''; ilceler(); markalar();
for (const k of ['ilan_tipi', 'arac_tipi', 'il', 'ilce', 'yuk_turu', 'marka', 'siralama']) { const v = u.get(k); if (v) f.elements[k].value = v; if (f.elements[k].selectedIndex === -1) f.elements[k].selectedIndex = 0; }

let sayfa = 1, sira = 0;
async function getir(ekle) {
  const n = ++sira, q = new URLSearchParams([...new FormData(f)].filter(([, v]) => v));
  history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '')); $('#sifirla').hidden = !q.size;
  sayfa = ekle ? sayfa + 1 : 1; q.set('page', sayfa); q.set('limit', 20); daha.disabled = true;
  try {
    const d = await istek('/ilanlar?' + q); if (n !== sira) return;
    if (!ekle) liste.replaceChildren(); liste.append(...d.ilanlar.map(ilanSatiri));
    adet.textContent = d.toplam ? `${d.toplam} ilan` : 'Bu süzgeçle eşleşen ilan yok.'; daha.hidden = sayfa >= d.toplam_sayfa;
    if (!d.toplam) liste.append(el('p', { class: 'bos' }, 'Süzgeci genişletebilir ya da ilk ilanı sen verebilirsin. ', el('a', { href: 'ilan.html' }, 'İlan ver')));
  } catch (e) { if (n !== sira) return; if (ekle) sayfa--; else liste.replaceChildren(); adet.textContent = e.message; daha.hidden = !ekle; } finally { if (n === sira) daha.disabled = false; }
}
f.addEventListener('change', e => { if (e.target === f.il) ilceler(); if (e.target === f.arac_tipi) markalar(); getir(); });
f.addEventListener('submit', e => e.preventDefault()); daha.addEventListener('click', () => getir(true));
$('#sifirla').addEventListener('click', () => { f.reset(); f.arac_tipi.value = f.il.value = ''; ilceler(); markalar(); for (const s of f.querySelectorAll('select')) s.selectedIndex = 0; getir(); });
getir();
