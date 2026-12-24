import { $, el, istek, cerceve, girisGerekli, kullaniciYaz, secenekler, ARAC, ROL, tarih, sayi, yildiz, tost, mesgul } from './cekirdek.js';
if (girisGerekli()) basla();
async function basla() {
  let k; try { k = (await istek('/auth/me')).kullanici; } catch (e) { cerceve(); $('#ozet').textContent = e.message; return; }
  kullaniciYaz(k); cerceve(); const h = $('#hesap'), a = $('#arac');
  const yaz = () => { $('#ad').textContent = k.ad; $('#ozet').textContent = `${ROL[k.rol] || ''}${k.created_at ? `, ${tarih(k.created_at)} tarihinden beri üye` : ''}`; }; yaz();
  h.ad.value = k.ad || ''; h.email.value = k.email || ''; h.telefon.value = k.telefon || '';
  a.arac_turu.append(...secenekler(ARAC, 'Seç').flat()); a.arac_turu.value = k.arac_turu || ''; a.plaka.value = k.plaka || ''; a.kapasite.value = k.kapasite || ''; $('#aracKutu').hidden = k.rol !== 'SURUCU';
  const kaydet = (f, veri, m) => f.addEventListener('submit', e => { e.preventDefault(); mesgul($('button', f), async () => { k = (await istek('/auth/profil', { yontem: 'PUT', veri: veri() })).kullanici; kullaniciYaz(k); yaz(); tost(m); }); });
  kaydet(h, () => ({ ad: h.ad.value.trim(), email: h.email.value.trim() }), 'Bilgilerin kaydedildi.'); kaydet(a, () => ({ arac_turu: a.arac_turu.value, plaka: a.plaka.value.trim(), kapasite: a.kapasite.value }), 'Makinen kaydedildi.');
  const p = $('#puan'); try {
    const d = await istek('/puanlar/kullanici/' + k.id), l = d.puanlar || [], n = d.kullanici?.rating_count || l.length;
    if (!n) return p.append(el('p', {}, 'Henüz puanın yok. İlk işin bitince karşı taraf seni puanlayabilir.'));
    p.append(el('p', { class: 'tutar', style: 'font-size:46px' }, yildiz(d.kullanici.rating)), el('p', {}, `${n} değerlendirme`), el('div', { class: 'dagilim' }, [5, 4, 3, 2, 1].map(y => { const s = d.dagilim?.[y] ?? l.filter(x => x.puan === y).length; return el('div', {}, el('span', {}, `${y} yıldız`), el('meter', { min: '0', max: String(n), 'aria-label': `${y} yıldız`, value: s }), el('span', {}, sayi(s))); })),
      el('div', { class: 'satirlar' }, l.slice(0, 20).map(x => el('div', { class: 'satir', style: 'display:block' }, el('p', {}, el('b', {}, x.veren_ad || 'Kullanıcı'), ' ', yildiz(x.puan)), x.yorum && el('p', {}, x.yorum), el('small', {}, tarih(x.created_at))))));
  } catch (e) { p.append(el('p', {}, e.message)); }
}
