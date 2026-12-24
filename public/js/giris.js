import { $, el, istek, cerceve, jeton, oturumAc, tost, pencere, mesgul } from './cekirdek.js';
cerceve({ alt: false });
const u = new URLSearchParams(location.search), h = location.hash, r = u.get('redirect'), hedef = r && /^\/(?![\/\\])/.test(r) ? r : 'dashboard.html';
const git = () => location.replace(hedef), G = $('#giris'), K = $('#kayit');
if (jeton()) git();

function sekme(k) { for (const [f, s, a] of [[G, $('#sGiris'), !k], [K, $('#sKayit'), k]]) { f.hidden = !a; s.setAttribute('aria-selected', a); s.tabIndex = a ? 0 : -1; } }
$('#sGiris').addEventListener('click', () => sekme(false)); $('#sKayit').addEventListener('click', () => sekme(true));
$('[role=tablist]').addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { sekme(G.hidden === false); $('[aria-selected=true]').focus(); } });
sekme(h.includes('kayit') || u.get('tab') === 'register'); if (h.includes('tir') || u.get('rol') === 'surucu') K.rol.value = 'SURUCU';
document.querySelectorAll('.goster').forEach(b => b.addEventListener('click', () => { const i = b.previousElementSibling, a = i.type === 'password'; i.type = a ? 'text' : 'password'; b.textContent = a ? 'Gizle' : 'Göster'; }));

const gonder = (f, is) => f.addEventListener('submit', async e => { e.preventDefault(); const b = $('button.turuncu', f), y = $('.uyari', f); y.textContent = ''; b.disabled = true; try { await is(f); } catch (x) { y.textContent = x.message; b.disabled = false; } });
gonder(G, async f => { const email = f.email.value.trim(), sifre = f.sifre.value; oturumAc(await istek('/auth/giris', { yontem: 'POST', veri: { email, sifre } })); window.supabaseEmailSignIn?.(email, sifre)?.catch(() => {}); git(); });
K.telefon.addEventListener('input', () => { K.telefon.value = K.telefon.value.replace(/\D/g, '').slice(0, 11); });
K.sifre.addEventListener('input', () => { const s = K.sifre.value, p = (s.length >= 10) + /[A-ZÇĞİÖŞÜ]/.test(s) + /\d/.test(s) + /[^\p{L}\d]/u.test(s); $('#guc').textContent = s.length < 6 ? 'En az 6 karakter' : p < 2 ? 'Zayıf şifre. Uzat, rakam ya da büyük harf ekle.' : p < 4 ? 'İyi şifre' : 'Güçlü şifre'; });
gonder(K, async f => {
  const telefon = f.telefon.value; if (telefon.length < 10) throw new Error('Telefon numarasını eksiksiz yaz.');
  const email = f.email.value.trim(), sifre = f.sifre.value; oturumAc(await istek('/auth/kayit', { yontem: 'POST', veri: { ad: f.ad.value.trim(), email, telefon, sifre, rol: f.rol.value } })); window.supabaseEmailSignUp?.(email, sifre)?.catch(() => {}); git();
});

// ── Google (supabase.js bu iki işlevi pencere üzerinden çağırır) ──
window.showToast = (m, t) => tost(m, t === 'error');
window.showGoogleRoleModal = o => {
  const ac = rol => async e => mesgul(e.currentTarget, async () => { oturumAc(await istek('/auth/supabase-bridge', { yontem: 'POST', veri: { supabase_token: o.access_token, rol } })); git(); });
  pencere('Hesabını nasıl kullanacaksın?', el('div', { class: 'dugmeler' }, el('button', { class: 'dugme turuncu', type: 'button', onclick: ac('MUSTERI') }, 'İşim var, makine arıyorum'), el('button', { class: 'dugme koyu', type: 'button', onclick: ac('SURUCU') }, 'Makinem var, iş arıyorum')));
};
$('#google').addEventListener('click', () => { if (window.supabase && window.supabaseGoogleSignIn) window.supabaseGoogleSignIn(); else tost('Google ile giriş şu an açılamıyor. E-postanla devam edebilirsin.', true); });

// ── Şifre sıfırlama ──
$('#unuttum').addEventListener('click', () => {
  const y = el('p', { class: 'uyari', role: 'alert' }), f1 = el('form', { class: 'form' }, el('p', {}, 'E-posta adresini yaz, sıfırlama kodunu gönderelim.'), el('label', { class: 'alan' }, 'E-posta', el('input', { name: 'email', type: 'email', required: true, value: G.email.value })), el('button', { class: 'dugme turuncu' }, 'Kodu gönder'));
  const f2 = el('form', { class: 'form', hidden: true }, el('p', { id: 'kodNot' }), el('label', { class: 'alan' }, 'Kod', el('input', { name: 'otp', inputmode: 'numeric', autocomplete: 'one-time-code', required: true })), el('label', { class: 'alan' }, 'Yeni şifre', el('input', { name: 'sifre', type: 'password', autocomplete: 'new-password', minlength: '6', required: true })), el('button', { class: 'dugme turuncu' }, 'Şifreyi değiştir'));
  const d = pencere('Şifreni yenile', y, f1, f2), is = (f, g) => f.addEventListener('submit', async e => { e.preventDefault(); y.textContent = ''; const b = $('button', f); b.disabled = true; try { await g(); } catch (x) { y.textContent = x.message; } b.disabled = false; });
  is(f1, async () => { const c = await istek('/auth/sifre-sifirla-talep', { yontem: 'POST', veri: { email: f1.email.value.trim() } }); $('#kodNot', f2).textContent = c.mesaj || 'Kod gönderildi.'; f1.hidden = true; f2.hidden = false; f2.otp.focus(); });
  is(f2, async () => { await istek('/auth/sifre-sifirla', { yontem: 'POST', veri: { email: f1.email.value.trim(), otp: f2.otp.value.trim(), yeniSifre: f2.sifre.value } }); d.close(); G.email.value = f1.email.value; tost('Şifren değişti. Yeni şifrenle giriş yapabilirsin.'); G.sifre.focus(); });
});
