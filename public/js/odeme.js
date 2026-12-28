import { $, el, istek, cerceve, girisGerekli, para } from './cekirdek.js';
const u = new URLSearchParams(location.search), tip = u.get('tip'), id = u.get('id');
if (u.get('durum') === 'basarili') location.replace('odeme-basarili.html'); else if (u.get('durum')) location.replace('odeme-hata.html?' + u); else if (girisGerekli()) basla();
async function basla() {
  cerceve(); const b = $('#ode'), y = $('#uyari');
  $('#ozet').textContent = tip === 'surucu' ? 'Ödeyince işi alırsın ve iş sahibinin numarası açılır.' : 'Ödeyince iş, seçtiğin makine sahibine gider. O da ödeyince numaralarınız açılır. Süresinde ödemezse ücretinin tamamı iade edilir.';
  if (u.get('baslik')) $('#isAd').textContent = u.get('baslik'); $('#rota').textContent = u.get('rota') || '';
  if (!id || !['musteri', 'surucu'].includes(tip)) { y.textContent = 'Ödenecek iş bulunamadı. Panelinden yeniden dene.'; return; }
  try { const d = await istek('/odeme/bilgi'); $('#net').textContent = para(d.net); $('#kdvAd').textContent = `KDV (%${d.kdv_orani})`; $('#kdv').textContent = para(d.kdv); $('#toplam').textContent = para(d.toplam); b.textContent = `${para(d.toplam)} öde`; b.disabled = false; } catch (e) { y.textContent = e.message; return; }
  b.addEventListener('click', async () => {
    const m = b.textContent; b.disabled = true; b.textContent = 'iyzico açılıyor'; y.textContent = '';
    try { const d = await istek(`/odeme/${tip}/${encodeURIComponent(id)}`, { yontem: 'POST', veri: {} }); if (d.paymentPageUrl) return location.assign(d.paymentPageUrl); if (d.sandbox) return location.assign('odeme-basarili.html?deneme=1'); throw new Error('Ödeme sayfası açılamadı. Tekrar dene.'); } catch (e) { y.textContent = e.message; b.disabled = false; b.textContent = m; }
  });
}
