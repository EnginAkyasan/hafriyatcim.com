# İstanbul sokağı sahnesi

Sitedeki `public/gorsel/sokak*.{webp,jpg}` görsellerinin kaynağı. Sokak, binalar, Galata Kulesi, işçiler ve zemin
`sokak.py` içinde koddan kurulur; makineler sitedeki 3B modellerden (`public/js/makineler.js`) gelir.

| Dosya | İşi |
| --- | --- |
| `sokak.py` | Sahneyi kurar, `sokak.blend` yazar (yaklaşık 1 dk) |
| `cek.py` | Kareyi çizer: `cek.py cikti.png en boy örnek` |
| `isle.py` | Işık taşması, renk ve kenar karartma: `isle.py girdi.png cikti.png` |
| `aktar.js` | Makine modelleri değişirse `model.json.gz` ve `logo.png` dosyalarını yeniler (playwright ister) |
| `kare-2400.webp` | Sitede kullanılan karenin büyük hali |

## Çalıştırma

Python 3.13 ve Liberation Sans yazı tipi (`fonts-liberation`) gerekir.

```bash
python3.13 -m venv .venv
.venv/bin/pip install bpy==5.3.1 numpy scikit-image pillow
.venv/bin/python sokak.py
.venv/bin/python cek.py onizleme.png 1000 500 20    # yaklaşık 1 dk
.venv/bin/python cek.py son.png 2400 1200 72        # 4 çekirdekte yaklaşık 15 dk
.venv/bin/python isle.py son.png istanbul-sokak.png
```

`sokak.blend` Blender'da da açılır. Kamera, güneş ve sis ayarları `sokak.py` dosyasının sonundadır.
